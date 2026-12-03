# 📦 Moving the Job Queue to Postgres

This document outlines the background, the proposed approach, and the key benefits of the change.

## 🎯 Overview

We move the **job queue** from **Redis** to **Postgres**.

---

## 📋 Background

- Redis today
- Queue only
- Extra server
- Separate backups
- More alerts
- Paged twice
- Version drift

---

## ✨ Benefits

- **Simplicity:** One **database** instead of two.
- **Cost:** No **Redis** bill.
- **Reliability:** **Transactions** for jobs.
- **Operations:** One **backup** system.
- **Monitoring:** Fewer **alerts**.
- **Skills:** The **team** knows Postgres.

---

## ⚠️ Risks

> **Note:** Load could grow.

> **Important:** Workers need a locking select.

> **Warning:** Test the migration first.

> **Tip:** Keep Redis for a week.

---

## 🔑 Takeaways

- **Postgres** replaces **Redis** for the **queue**.
- Fewer **servers**, fewer **alerts**.
