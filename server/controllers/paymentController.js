const Stripe = require("stripe");
const mongoose = require("mongoose");
const Service = require("../models/Service");
const Payment = require("../models/Payment");

const getStripe = () => {
    if (!process.env.STRIPE_SECRET_KEY) {
        const error = new Error("Stripe is not configured. Set STRIPE_SECRET_KEY in server/.env.");
        error.statusCode = 503;
        throw error;
    }
    return new Stripe(process.env.STRIPE_SECRET_KEY);
};

async function recordPaidCheckoutSession(session, paymentRecord = null, eventId = null) {
    if (session.mode !== "payment" || session.payment_status !== "paid") return null;

    const serviceId = session.metadata?.serviceId || paymentRecord?.service?.toString();
    const customerId = session.metadata?.customerId || paymentRecord?.customer?.toString();
    if (!mongoose.Types.ObjectId.isValid(serviceId) || !mongoose.Types.ObjectId.isValid(customerId)) {
        return null;
    }

    const service = await Service.findOne({ _id: serviceId, customer: customerId });
    if (!service) return null;

    const expectedAmount = Math.round(Number(service.cost) * 100);
    if (
        session.currency !== "inr" ||
        !Number.isSafeInteger(expectedAmount) ||
        expectedAmount <= 0 ||
        session.amount_total !== expectedAmount
    ) {
        return null;
    }

    const previousPayment = paymentRecord || await Payment.findOne({ stripeSessionId: session.id }).select("paidAt");
    const payment = await Payment.findOneAndUpdate(
        { stripeSessionId: session.id },
        {
            $set: {
                status: "Paid",
                paymentIntentId: session.payment_intent || null,
                paidAt: previousPayment?.paidAt || new Date(),
                ...(eventId ? { stripeEventId: eventId } : {})
            },
            $setOnInsert: {
                customer: customerId,
                service: service._id,
                amount: Number(session.amount_total) / 100,
                currency: session.currency || "inr"
            }
        },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    service.paymentStatus = "paid";
    if (service.status === "Pending") service.status = "Confirmed";
    if (!service.serviceStatus) {
        service.serviceStatus = "BOOKING_CONFIRMED";
        service.statusHistory.push({
            status: "BOOKING_CONFIRMED",
            message: "Payment confirmed. Booking approved and ready for service processing.",
            updatedAt: new Date()
        });
    }
    service.stripeSessionId = session.id;
    await service.save();
    return { service, payment };
}

// Customer can only pay for their own service. Amount is always read from MongoDB.
const createCheckoutSession = async (req, res) => {
    try {
        const { serviceId } = req.body;
        if (!serviceId || !mongoose.Types.ObjectId.isValid(serviceId)) {
            return res.status(400).json({ message: "A valid serviceId is required." });
        }

        const service = await Service.findOne({
            _id: serviceId,
            customer: req.user.id
        }).populate("vehicle", "brand model registrationNumber");

        if (!service) {
            return res.status(404).json({ message: "Service booking not found." });
        }
        if (service.status === "Cancelled") {
            return res.status(400).json({
                message: "A cancelled service cannot be paid."
            });
        }

        const existingPaidPayment = await Payment.findOne({
            service: service._id,
            status: "Paid"
        });

        if (service.paymentStatus === "paid" || existingPaidPayment) {
            return res.status(409).json({
                message: "This service has already been paid."
            });
        }
        const rupees = Number(service.cost);
        const amountInPaise = Math.round(rupees * 100);
        if (!Number.isFinite(rupees) || rupees <= 0 || !Number.isSafeInteger(amountInPaise) || amountInPaise <= 0) {
            return res.status(400).json({ message: "The service must have a valid amount greater than ₹0 before payment." });
        }

        const stripe = getStripe();

        // Reuse an open Checkout Session so repeated clicks cannot create duplicate payments.
        if (service.stripeSessionId && service.paymentStatus === "pending") {
            const existingSession = await stripe.checkout.sessions.retrieve(service.stripeSessionId);
            if (existingSession.status === "open" && existingSession.url) {
                return res.status(200).json({ url: existingSession.url });
            }
            if (existingSession.status === "complete") {
                if (existingSession.payment_status === "paid") {
                    const recorded = await recordPaidCheckoutSession(existingSession);
                    return res.status(200).json({
                        paid: true,
                        paymentStatus: "Paid"
                    });
                }
                return res.status(409).json({ message: "Checkout was completed and payment confirmation is processing. Refresh the booking shortly." });
            }
        }

        const session = await stripe.checkout.sessions.create({
            mode: "payment",
            line_items: [{
                price_data: {
                    currency: "inr",
                    unit_amount: amountInPaise,
                    product_data: {
                        name: `${service.serviceType} - AutoCare`,
                        description: `Vehicle: ${service.vehicle?.registrationNumber || "AutoCare service"}`
                    }
                },
                quantity: 1
            }],
            metadata: {
                serviceId: service._id.toString(),
                customerId: req.user.id.toString()
            },
            success_url: `${process.env.CLIENT_URL || "http://localhost:5173"}/payment/success?service_id=${service._id}&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${process.env.CLIENT_URL || "http://localhost:5173"}/payment/cancel?service_id=${service._id}&session_id={CHECKOUT_SESSION_ID}`
        });

        // Upsert so a fast Stripe webhook and this request cannot create duplicate
        // payment records for the same Checkout Session.
        await Payment.updateOne(
            { stripeSessionId: session.id },
            {
                $setOnInsert: {
                    customer: req.user.id,
                    service: service._id,
                    amount: rupees,
                    currency: "inr",
                    status: "Pending"
                }
            },
            { upsert: true }
        );

        // Do not overwrite a paid state if Stripe's webhook completed during this request.
        await Service.updateOne(
            { _id: service._id, customer: req.user.id, paymentStatus: { $ne: "paid" } },
            { $set: { paymentStatus: "pending", stripeSessionId: session.id } }
        );

        return res.status(200).json({ url: session.url });
    } catch (error) {
        console.error("Stripe Checkout creation failed:", error.message);
        return res.status(error.statusCode || 500).json({
            message: error.statusCode ? error.message : "Could not start Stripe Checkout."
        });
    }
};

const cancelCheckoutSession = async (req, res) => {
    try {
        const { serviceId, sessionId } = req.body || {};
        if (!mongoose.Types.ObjectId.isValid(serviceId) || typeof sessionId !== "string") {
            return res.status(400).json({ message: "A valid serviceId and Checkout sessionId are required." });
        }

        const service = await Service.findOne({ _id: serviceId, customer: req.user.id });
        if (!service) return res.status(404).json({ message: "Service booking not found." });
        if (service.stripeSessionId !== sessionId) {
            return res.status(403).json({ message: "This Checkout Session does not belong to this service." });
        }

        const stripe = getStripe();
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (
            session.metadata?.serviceId !== service._id.toString() ||
            session.metadata?.customerId !== req.user.id.toString()
        ) {
            return res.status(403).json({ message: "Checkout Session verification failed." });
        }

        if (session.payment_status === "paid") {
            const recorded = await recordPaidCheckoutSession(session);
            if (!recorded) return res.status(409).json({ message: "Stripe payment could not be matched to this service." });
            return res.status(200).json({ cancelled: false, paid: true, paymentStatus: "Paid" });
        }
        if (session.status === "open") {
            await stripe.checkout.sessions.expire(sessionId);
        }
        const expiredSession = session.status === "open"
            ? await stripe.checkout.sessions.retrieve(sessionId)
            : session;
        if (expiredSession.status !== "expired") {
            return res.status(409).json({ message: "Checkout is still processing. Refresh payment status shortly." });
        }

        await Payment.updateOne(
            { stripeSessionId: sessionId, status: { $ne: "Paid" } },
            { $set: { status: "Cancelled", cancelledAt: new Date() } }
        );
        await Service.updateOne(
            { _id: service._id, paymentStatus: { $ne: "paid" } },
            { $set: { paymentStatus: "failed" } }
        );

        return res.status(200).json({ cancelled: true, paymentStatus: "Cancelled", servicePaymentStatus: "failed" });
    } catch (error) {
        console.error("Stripe Checkout cancellation failed:", error.message);
        return res.status(error.statusCode || 502).json({
            message: error.statusCode ? error.message : "Could not confirm the cancelled Checkout session."
        });
    }
};

const getPaymentStatus = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.serviceId)) {
            return res.status(400).json({ message: "A valid serviceId is required." });
        }
        const service = await Service.findOne({
            _id: req.params.serviceId,
            customer: req.user.id
        });
        if (!service) return res.status(404).json({ message: "Service booking not found." });

        const payment = await Payment.findOne({ service: service._id }).sort({ updatedAt: -1 });
        return res.status(200).json({
            success: true,
            serviceId: service._id,
            amount: Number(service.cost || 0),
            currency: "inr",
            paymentStatus: payment?.status || (service.paymentStatus === "paid" ? "Paid" : "Pending"),
            servicePaymentStatus: service.paymentStatus,
            paymentDate: payment?.paidAt || null,
            stripeSessionId: payment?.stripeSessionId || service.stripeSessionId || null
        });
    } catch (_error) {
        return res.status(500).json({ message: "Could not retrieve payment status." });
    }
};

// The success redirect checks the hosted Checkout Session directly so a delayed or
// locally unavailable webhook does not leave a completed card payment marked pending.
const confirmCheckoutSession = async (req, res) => {
    try {
        const { serviceId, sessionId } = req.body || {};
        if (!mongoose.Types.ObjectId.isValid(serviceId) || typeof sessionId !== "string" || !sessionId.startsWith("cs_")) {
            return res.status(400).json({ message: "A valid serviceId and Checkout sessionId are required." });
        }

        const service = await Service.findOne({ _id: serviceId, customer: req.user.id });
        if (!service) return res.status(404).json({ message: "Service booking not found." });
        if (service.stripeSessionId !== sessionId) {
            return res.status(403).json({ message: "This Checkout Session does not belong to this service." });
        }

        const stripe = getStripe();
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (
            session.mode !== "payment" ||
            session.metadata?.serviceId !== service._id.toString() ||
            session.metadata?.customerId !== req.user.id.toString()
        ) {
            return res.status(403).json({ message: "Checkout Session verification failed." });
        }

        if (session.payment_status !== "paid") {
            return res.status(202).json({ success: true, paid: false, paymentStatus: service.paymentStatus });
        }

        const expectedAmount = Math.round(Number(service.cost) * 100);
        if (session.currency !== "inr" || session.amount_total !== expectedAmount) {
            return res.status(409).json({ message: "The Checkout amount does not match this service estimate." });
        }

        const recorded = await recordPaidCheckoutSession(session);
        if (!recorded) return res.status(404).json({ message: "Could not match this payment to your service booking." });
        return res.status(200).json({
            success: true,
            paid: true,
            paymentStatus: "paid"
        });
    } catch (error) {
        console.error("Stripe Checkout confirmation failed:", error.message);
        return res.status(error.statusCode || 502).json({
            message: error.statusCode ? error.message : "Could not verify payment with Stripe. Refresh and try again."
        });
    }
};

// This handler must receive the raw request body; do not put express.json() before it.
const handleStripeWebhook = async (req, res) => {
    let event;
    try {
        if (!process.env.STRIPE_WEBHOOK_SECRET) {
            return res.status(503).send("Stripe webhook is not configured.");
        }
        const stripe = getStripe();
        const signature = req.headers["stripe-signature"];
        event = stripe.webhooks.constructEvent(
            req.body,
            signature,
            process.env.STRIPE_WEBHOOK_SECRET
        );
    } catch (error) {
        console.error("Stripe webhook signature verification failed:", error.message);
        return res.status(400).send(`Webhook Error: ${error.message}`);
    }

    try {
        const alreadyProcessed = await Payment.findOne({ stripeEventId: event.id }).select("_id");
        if (alreadyProcessed) {
            return res.status(200).json({ received: true, duplicate: true });
        }

        if (
            event.type === "checkout.session.completed" ||
            event.type === "checkout.session.async_payment_succeeded"
        ) {
            const session = event.data.object;

            if (session.payment_status === "paid") {
                const payment = await Payment.findOne({
                    stripeSessionId: session.id
                });
                const recorded = await recordPaidCheckoutSession(session, payment, event.id);
                if (!recorded) throw new Error("Paid Checkout session did not match a valid service and amount.");
            }
        } else if (event.type === "checkout.session.async_payment_failed" ||
                   event.type === "checkout.session.expired") {
            const session = event.data.object;
            const serviceId = session.metadata?.serviceId;

            if (serviceId && mongoose.Types.ObjectId.isValid(serviceId)) {
                await Payment.updateOne(
                    { stripeSessionId: session.id, status: { $ne: "Paid" } },
                    { $set: { status: event.type === "checkout.session.expired" ? "Cancelled" : "Failed", cancelledAt: new Date(), stripeEventId: event.id } }
                );
                await Service.updateOne(
                    { _id: serviceId, stripeSessionId: session.id, paymentStatus: { $ne: "paid" } },
                    { $set: { paymentStatus: "failed" } }
                );
            }
        }
        return res.status(200).json({ received: true });
    } catch (error) {
        console.error("Stripe webhook processing failed:", error.message);
        return res.status(500).json({ message: "Webhook processing failed." });
    }
};

module.exports = {
    createCheckoutSession,
    confirmCheckoutSession,
    cancelCheckoutSession,
    getPaymentStatus,
    handleStripeWebhook,
    sendPaymentConfirmationOnce
};
