import { DefaultSession } from "next-auth";
import type { RestrictableModule } from "@/models/User";

// Extiende los tipos de NextAuth para que `session.user.role`,
// `session.user.id` y `session.user.restrictedModules` existan sin castear
// "a mano" en cada archivo.
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: "OWNER" | "ACCOUNTANT";
      restrictedModules: RestrictableModule[];
      // Legajo de Empleados ligado a esta cuenta (ver User.employeeId) —
      // solo para mostrar la foto real como avatar en el Dashboard.
      employeeId?: string;
      // Foto propia de la cuenta (ver User.foto), para cuando no hay
      // legajo de Empleados ligado — ver comentario en User.ts.
      foto?: string;
    } & DefaultSession["user"];
  }

  interface User {
    id: string;
    role: "OWNER" | "ACCOUNTANT";
    restrictedModules: RestrictableModule[];
    employeeId?: string;
    foto?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: "OWNER" | "ACCOUNTANT";
    restrictedModules: RestrictableModule[];
    employeeId?: string;
    foto?: string;
    // Última vez que el callback jwt releyó el usuario en la base (ms).
    checkedAt?: number;
  }
}