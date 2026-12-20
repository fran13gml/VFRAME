import { describe, expect, it } from "vitest";
import { origenesEditor } from "../lib/origen-editor";

describe("orígenes del editor", () => {
  it("en el propio equipo admite 127.0.0.1 y localhost; fuera, solo el configurado; basura, ninguno", () => {
    expect(origenesEditor("http://127.0.0.1:3100")).toEqual(["http://127.0.0.1:3100", "http://localhost:3100"]);
    expect(origenesEditor("http://localhost:3100/")).toEqual(["http://localhost:3100", "http://127.0.0.1:3100"]);
    expect(origenesEditor("https://editor.vframe.es")).toEqual(["https://editor.vframe.es"]);
    expect(origenesEditor("javascript:alert(1)")).toEqual([]);
    expect(origenesEditor("no es url")).toEqual([]);
    expect(origenesEditor(undefined)).toEqual([]);
  });
});
