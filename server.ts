import "dotenv/config";
import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { initSchema } from "./server/db";
import { seedIfEmpty } from "./server/seed";
import { authAndPublicRouter } from "./server/routes/authAndPublic";
import { donorAndPmiRouter } from "./server/routes/donorAndPmi";
import { traceabilityAndLogisticsRouter } from "./server/routes/traceabilityAndLogistics";
import { bppdAdminAiReportsRouter } from "./server/routes/bppdAdminAiReports";

async function startServer() {
  initSchema();
  seedIfEmpty();

  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "2mb" }));

  // Healthcheck
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", app: "SELARAS+", database: "sqlite" });
  });

  // API Routes
  app.use("/api", authAndPublicRouter);
  app.use("/api", donorAndPmiRouter);
  app.use("/api", traceabilityAndLogisticsRouter);
  app.use("/api", bppdAdminAiReportsRouter);

  // Vite Dev Middleware or Static Production Build
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SELARAS+ server berjalan pada http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Gagal menjalankan server SELARAS+:", err);
  process.exit(1);
});
