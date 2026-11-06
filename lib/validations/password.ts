import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 12;
/** bcrypt ignores everything after 72 bytes, so a longer password would be weaker than it looks. */
export const PASSWORD_MAX_BYTES = 72;

export const passwordFitsBcrypt = (password: string) => new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine(passwordFitsBcrypt, `Password is too long (${PASSWORD_MAX_BYTES} bytes at most)`);
