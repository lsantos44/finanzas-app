import { describe, expect, it } from "vitest";
import { bancoMinimo, desenvolver, envolver, ErrorLlave, juntarCredencial, nuevaLlave, separarCredencial } from "../src/cifrado.js";

const copia = () => ({
  app: "finanzas-personales", version: 3, updatedAt: 1700000000000, envio: "abc", dispositivo: { id: "d1", nombre: "iPhone" },
  cfg: { rules: [{ p: "SUPER EJEMPLO", c: "Supermercado" }] },
  movs: Array.from({ length: 300 }, (_, i) => ({ id: i, c: "Compra de prueba " + i, a: -12.5 })),
  bank: { workerUrl: "https://x.test", token: "", connections: [{ id: "bc0", aspsp: "Banco Prueba", sessionId: "s-1", accountUid: "u-1", accountName: "Cuenta nómina", accountIban: "ES00 0000" }] },
});

describe("copia cifrada", () => {
  it("cifra todo salvo lo que el servidor necesita y vuelve igual", async () => {
    const l = nuevaLlave();
    const env = await envolver(copia(), l);
    const txt = JSON.stringify(env);
    expect(txt).not.toContain("SUPER EJEMPLO");
    expect(txt).not.toContain("Cuenta nómina");
    expect(txt).not.toContain("ES00");
    expect(env.bank).toEqual({ connections: [{ sessionId: "s-1", accountUid: "u-1", aspsp: "Banco Prueba" }] });
    expect(env.envio).toBe("abc");
    expect(env.dispositivo.nombre).toBe("iPhone");
    expect(txt.length).toBeLessThan(JSON.stringify(copia()).length); // comprimida
    expect(await desenvolver(env, l)).toEqual(copia());
  });
  it("sin llave o con otra no se lee", async () => {
    const env = await envolver(copia(), nuevaLlave());
    await expect(desenvolver(env, null)).rejects.toMatchObject({ tipo: "falta" });
    await expect(desenvolver(env, nuevaLlave())).rejects.toBeInstanceOf(ErrorLlave);
  });
  it("una copia sin cifrar pasa tal cual", async () => {
    expect(await desenvolver(copia(), null)).toEqual(copia());
  });
  it("cada guardado usa un IV distinto", async () => {
    const l = nuevaLlave();
    const a = await envolver(copia(), l), b = await envolver(copia(), l);
    expect(a.cifrado.iv).not.toBe(b.cifrado.iv);
  });
  it("la credencial lleva contraseña y llave, y una contraseña normal no se confunde", () => {
    const l = nuevaLlave();
    expect(separarCredencial(juntarCredencial("tok-123", l))).toEqual({ token: "tok-123", llave: l });
    expect(separarCredencial("mi.contraseña.con.puntos")).toEqual({ token: "mi.contraseña.con.puntos", llave: null });
    expect(juntarCredencial("tok", null)).toBe("tok");
  });
  it("banco mínimo ignora conexiones sin sesión", () => {
    expect(bancoMinimo({ connections: [{ aspsp: "X" }] })).toEqual({ connections: [] });
    expect(bancoMinimo(undefined)).toEqual({ connections: [] });
  });
});
