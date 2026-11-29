# ⚙️ FoodHub – Backend

The backend service for **FoodHub**, a multi-vendor food ordering platform. It powers user authentication, role-based access control, restaurant and menu management, order lifecycles, and customer reviews & ratings.

---

## 📌 What It Does

- **Authentication & Role Management:** Secures endpoints and separates permissions across three user roles (`Customer`, `Vendor`, and `Admin`).
- **Vendor Operations:** Enables restaurant owners to manage their restaurant profile, add/update menu items, and process incoming orders.
- **Customer Ordering & Reviews:** Handles cart checkout, order status tracking, and customer reviews & ratings.
- **Admin Oversight:** Gives platform admins full control to manage users, approve or manage restaurants, and view all orders and menus across the system.

---

## 🛠️ Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **Language:** TypeScript
- **Database:** PostgreSQL
- **ORM:** Prisma ORM

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** (v18+)
- **PostgreSQL**

### 1. Install Dependencies

```bash
npm install
```

### 2. Environment Setup

Create a `.env` file in the root directory:

```env
PORT=5000
DATABASE_URL="postgresql://postgres:password@localhost:5432/foodhub?schema=public"
JWT_SECRET="your_jwt_secret_key"
```

### 3. Run Database Migrations

```bash
npx prisma migrate dev
```

### 4. Start the Server

```bash
# Development
npm run dev

# Production
npm run build
npm start
```
