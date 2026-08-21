import { Hono } from "hono";
import { jsonValidator } from "../utils/validate.ts";
import { query, withTransaction } from "../db/client.ts";
import { seedDealStagesForUser } from "../db/seedDefaults.ts";
import { hashPassword, verifyPassword } from "../utils/password.ts";
import { signToken } from "../utils/jwt.ts";
import { setAuthCookie, clearAuthCookie } from "../utils/authCookie.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { isRegistrationEnabled, isUserLimitReached } from "../utils/systemSettings.ts";
import { registerSchema, loginSchema, changePasswordSchema } from "../schemas/auth.schema.ts";
import type { UserRow } from "../types/db.ts";
import type { AppVariables } from "../types/hono.ts";

const auth = new Hono<{ Variables: AppVariables }>();

function toPublicUser(
  user:
    & Pick<UserRow, "id" | "email" | "first_name" | "last_name" | "role">
    & Partial<Pick<UserRow, "created_at" | "updated_at">>,
) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    role: user.role,
    ...(user.created_at && { createdAt: user.created_at }),
    ...(user.updated_at && { updatedAt: user.updated_at }),
  };
}

auth.post("/register", jsonValidator(registerSchema), async (c) => {
  const { email, password, firstName, lastName } = c.req.valid("json");

  if (!(await isRegistrationEnabled())) {
    return c.json(
      { message: "User registration is currently disabled by the administrator" },
      403,
    );
  }
  if (await isUserLimitReached()) {
    return c.json({ message: "Maximum number of users reached. Contact administrator." }, 403);
  }

  const existing = await query<{ id: number }>("SELECT id FROM users WHERE email = $1", [email]);
  if (existing.length > 0) {
    return c.json({ message: "User already exists" }, 400);
  }

  const hashedPassword = await hashPassword(password);

  const user = await withTransaction(async (tx) => {
    const [created] = await tx<Pick<UserRow, "id" | "email" | "first_name" | "last_name" | "role">>(
      `INSERT INTO users (email, password, first_name, last_name)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, first_name, last_name, role`,
      [email, hashedPassword, firstName, lastName],
    );
    await seedDealStagesForUser(tx, created.id);
    return created;
  });

  const token = await signToken({ userId: user.id, email: user.email });
  setAuthCookie(c, token);

  return c.json({ message: "User created successfully", user: toPublicUser(user) }, 201);
});

auth.post("/login", jsonValidator(loginSchema), async (c) => {
  const { email, password } = c.req.valid("json");

  const rows = await query<UserRow>(
    "SELECT id, email, password, first_name, last_name, role FROM users WHERE email = $1",
    [email],
  );
  if (rows.length === 0) {
    return c.json({ message: "Invalid credentials" }, 401);
  }

  const user = rows[0];
  if (!(await verifyPassword(password, user.password))) {
    return c.json({ message: "Invalid credentials" }, 401);
  }

  const token = await signToken({ userId: user.id, email: user.email });
  setAuthCookie(c, token);

  return c.json({ message: "Login successful", user: toPublicUser(user) });
});

auth.get("/me", authenticateToken, (c) => {
  return c.json({ user: toPublicUser(c.get("user")) });
});

auth.put(
  "/change-password",
  authenticateToken,
  jsonValidator(changePasswordSchema),
  async (c) => {
    const { currentPassword, newPassword } = c.req.valid("json");
    const currentUser = c.get("user");

    const rows = await query<Pick<UserRow, "id" | "password">>(
      "SELECT id, password FROM users WHERE id = $1",
      [currentUser.id],
    );
    if (rows.length === 0) {
      return c.json({ message: "User not found" }, 404);
    }

    const { password: currentHash } = rows[0];
    if (!(await verifyPassword(currentPassword, currentHash))) {
      return c.json({ message: "Current password is incorrect" }, 400);
    }
    if (await verifyPassword(newPassword, currentHash)) {
      return c.json({ message: "New password must be different from current password" }, 400);
    }

    const hashedNewPassword = await hashPassword(newPassword);
    await query("UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2", [
      hashedNewPassword,
      currentUser.id,
    ]);

    return c.json({ message: "Password changed successfully" });
  },
);

auth.post("/logout", authenticateToken, (c) => {
  clearAuthCookie(c);
  return c.json({ message: "Logged out successfully" });
});

export default auth;
