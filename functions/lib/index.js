"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.setupTelegramWebhook = exports.sendTelegramNotification = exports.sendEmailReport = exports.telegramWebhook = void 0;
const functions = __importStar(require("firebase-functions"));
/**
 * Read a configuration value.
 *
 * Prefers `process.env`, because that is how 2nd-gen (Cloud Run) functions are
 * meant to receive secrets: Firebase parses the `functions/.env` file at deploy
 * time and injects it. `functions.config()` (Runtime Config) is deprecated and
 * is NOT reliably populated for Node 22 gen-2 functions — which is why a bot
 * token set with `firebase functions:config:set` still arrived empty and every
 * request answered 500 "Bot token not configured".
 *
 * The legacy path is kept as a fallback so an older deployment keeps working,
 * and wrapped because calling it can throw in newer SDK versions.
 */
function configValue(envName, legacyPath) {
    const fromEnv = process.env[envName];
    if (typeof fromEnv === 'string' && fromEnv.trim())
        return fromEnv.trim();
    try {
        return legacyPath()?.trim() || '';
    }
    catch {
        return '';
    }
}
function telegramBotToken() {
    return configValue('TELEGRAM_BOT_TOKEN', () => functions.config()?.telegram?.bot_token);
}
function sendGridKey() {
    return configValue('SENDGRID_API_KEY', () => functions.config()?.sendgrid?.api_key);
}
/**
 * Lazy import Firebase Admin - only when needed
 */
let adminModule = null;
async function getAdmin() {
    if (!adminModule) {
        adminModule = await Promise.resolve().then(() => __importStar(require('firebase-admin')));
        if (!adminModule.apps.length) {
            adminModule.initializeApp();
        }
    }
    return adminModule;
}
/**
 * Lazy import SendGrid - only when needed
 */
let sgMailModule = null;
async function getSgMail() {
    if (!sgMailModule) {
        sgMailModule = await Promise.resolve().then(() => __importStar(require('@sendgrid/mail')));
    }
    return sgMailModule.default;
}
/**
 * Helper: Send message via Telegram Bot API
 */
async function telegramRequest(botToken, path, body) {
    try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        return await response.json();
    }
    catch (error) {
        functions.logger.error('Telegram API error:', error);
        return null;
    }
}
/**
 * TELEGRAM BOT WEBHOOK - POST /telegram-webhook
 */
exports.telegramWebhook = functions.https.onRequest(async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    const botToken = telegramBotToken();
    if (!botToken) {
        res.status(500).json({ error: 'Bot token not configured' });
        return;
    }
    try {
        const message = req.body?.message;
        if (!message || !message.chat || !message.text) {
            res.status(200).json({ ok: true });
            return;
        }
        const chatId = String(message.chat.id);
        const text = message.text.trim();
        if (text.startsWith('/')) {
            const command = text.split(/\s+/)[0].slice(1).toLowerCase();
            switch (command) {
                case 'start':
                    await telegramRequest(botToken, '/sendMessage', {
                        chat_id: chatId,
                        text: '👋 Welcome to FinTrack Bot!\n\nCommands:\n/summary - Expense summary\n/budget - Budget status\n/alerts - Budget alerts\n/help - Help',
                        parse_mode: 'Markdown',
                    });
                    break;
                case 'summary':
                    await telegramRequest(botToken, '/sendMessage', {
                        chat_id: chatId,
                        text: '📊 Expense summary coming soon!',
                        parse_mode: 'Markdown',
                    });
                    break;
                case 'budget':
                    await telegramRequest(botToken, '/sendMessage', {
                        chat_id: chatId,
                        text: '💰 Budget status coming soon!',
                        parse_mode: 'Markdown',
                    });
                    break;
                case 'alerts':
                    await telegramRequest(botToken, '/sendMessage', {
                        chat_id: chatId,
                        text: '⚠️ Budget alerts coming soon!',
                        parse_mode: 'Markdown',
                    });
                    break;
                case 'help':
                default:
                    await telegramRequest(botToken, '/sendMessage', {
                        chat_id: chatId,
                        text: '📋 Commands:\n/start - Welcome\n/summary - Expense summary\n/budget - Budget status\n/alerts - Budget alerts',
                        parse_mode: 'Markdown',
                    });
                    break;
            }
        }
        res.status(200).json({ ok: true });
    }
    catch (error) {
        functions.logger.error('Webhook error:', error);
        res.status(500).json({ error: 'Internal error' });
    }
});
/**
 * SEND EMAIL REPORT - POST /send-email-report
 */
exports.sendEmailReport = functions.https.onRequest(async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    const apiKey = sendGridKey();
    if (!apiKey) {
        res.status(500).json({ error: 'SendGrid not configured' });
        return;
    }
    try {
        const { toEmail, subject, htmlContent, textContent } = req.body;
        if (!toEmail || !subject || !htmlContent) {
            res.status(400).json({ error: 'Missing fields' });
            return;
        }
        const sg = await getSgMail();
        sg.setApiKey(apiKey);
        await sg.send({
            to: toEmail,
            from: 'noreply@fintrack.app',
            subject,
            html: htmlContent,
            text: textContent || subject,
        });
        res.status(200).json({ success: true });
    }
    catch (error) {
        functions.logger.error('Email error:', error);
        res.status(500).json({ error: 'Failed to send email' });
    }
});
/**
 * TELEGRAM NOTIFICATION - POST /send-telegram-notification
 */
exports.sendTelegramNotification = functions.https.onRequest(async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    const botToken = telegramBotToken();
    if (!botToken) {
        res.status(500).json({ error: 'Bot token not configured' });
        return;
    }
    try {
        const { chatId, title, message } = req.body;
        if (!chatId || !title || !message) {
            res.status(400).json({ error: 'Missing fields' });
            return;
        }
        await telegramRequest(botToken, '/sendMessage', {
            chat_id: chatId,
            text: `🔔 *${title}*\n\n${message}`,
            parse_mode: 'Markdown',
        });
        res.status(200).json({ success: true });
    }
    catch (error) {
        functions.logger.error('Notification error:', error);
        res.status(500).json({ error: 'Failed to send notification' });
    }
});
/**
 * TELEGRAM WEBHOOK SETUP - POST /setup-telegram-webhook
 */
exports.setupTelegramWebhook = functions.https.onRequest(async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    const botToken = telegramBotToken();
    if (!botToken || !req.body.webhookUrl) {
        res.status(400).json({ error: 'Missing token or webhookUrl' });
        return;
    }
    try {
        const result = await telegramRequest(botToken, '/setWebhook', {
            url: req.body.webhookUrl,
            allowed_updates: ['message'],
            drop_pending_updates: true,
        });
        if (!result.ok) {
            res.status(500).json({ error: result.description || 'Failed' });
            return;
        }
        res.status(200).json({ success: true });
    }
    catch (error) {
        functions.logger.error('Webhook setup error:', error);
        res.status(500).json({ error: 'Failed to setup webhook' });
    }
});
//# sourceMappingURL=index.js.map