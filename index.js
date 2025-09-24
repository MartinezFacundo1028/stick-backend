import "dotenv/config";
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { Resend } from "resend";

const app = express();

// Variables de entorno con valores por defecto para desarrollo
const RESEND_API_KEY = process.env.RESEND_API_KEY || 're_demo_key';
const MAIL_FROM = process.env.MAIL_FROM || 'noreply@localhost.com';
const MAIL_TO = process.env.MAIL_TO || 'test@localhost.com';

const resend = new Resend(RESEND_API_KEY);

// --- Seguridad básica ---
const allowed = (process.env.CORS_ALLOW_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
app.use(cors({
    origin: function (origin, cb) {
        if (!origin) return cb(null, true);               // permite curl/postman
        if (allowed.includes(origin)) return cb(null, true);
        // En desarrollo, permitir localhost
        if (process.env.NODE_ENV !== 'production' && origin && origin.includes('localhost')) {
            return cb(null, true);
        }
        cb(new Error("Origen no permitido por CORS"));
    }
}));
app.use(express.json({ limit: "100kb" }));
app.use(rateLimit({
    windowMs: 60 * 1000, // 1 min
    max: 5,              // 5 req/min por IP
    standardHeaders: true,
    legacyHeaders: false,
}));

// --- Helpers ---
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || "");
const sanitizeText = (s) => String(s || "").slice(0, 5000);

// --- Rutas ---
app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/contact", async (req, res) => {
  try {
    const { nombre, email, mensaje, telefono, origen } = req.body || {};

    // Validaciones
    if (!nombre || !email || !mensaje) {
      return res.status(400).json({ ok: false, error: "Faltan campos: nombre, email y mensaje son obligatorios" });
    }
    if (!isEmail(email)) {
      return res.status(400).json({ ok: false, error: "Email inválido" });
    }

    // Contenido del mail
    const html = `
      <h2>Nuevo contacto desde la landing</h2>
      <ul>
        <li><b>Nombre:</b> ${sanitizeText(nombre)}</li>
        <li><b>Email:</b> ${sanitizeText(email)}</li>
        ${telefono ? `<li><b>Teléfono:</b> ${sanitizeText(telefono)}</li>` : ""}
        ${origen ? `<li><b>Origen:</b> ${sanitizeText(origen)}</li>` : ""}
      </ul>
      <p><b>Mensaje:</b></p>
      <p>${sanitizeText(mensaje).replace(/\n/g, "<br>")}</p>
    `;

    // Envío con Resend
    const result = await resend.emails.send({
      from: MAIL_FROM,
      to: MAIL_TO,
      reply_to: email,
      subject: `Contacto: ${sanitizeText(nombre)}`,
      html
    });

    if (result?.error) {
      console.error("RESEND ERROR:", result.error);
      
      // En desarrollo, simular éxito si no hay API key válida
      if (RESEND_API_KEY === 're_demo_key') {
        console.log("MODO DESARROLLO: Email simulado");
        console.log("=== EMAIL SIMULADO ===");
        console.log(`De: ${MAIL_FROM}`);
        console.log(`Para: ${MAIL_TO}`);
        console.log(`Asunto: Contacto: ${sanitizeText(nombre)}`);
        console.log(`Contenido: ${html}`);
        console.log("=====================");
        return res.json({ ok: true, id: "demo_email_id", dev: true });
      }
      
      return res.status(500).json({ ok: false, error: "No se pudo enviar (Resend)" });
    }

    res.json({ ok: true, id: result?.data?.id || null });
  } catch (err) {
    console.error("CONTACT ERROR:", err);
    res.status(500).json({ ok: false, error: "Error interno" });
  }
});

// --- Start ---
const PORT = Number(process.env.PORT || 8080);
app.listen(PORT, () => console.log(`Mail API escuchando en :${PORT}`));
