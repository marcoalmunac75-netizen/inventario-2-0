import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const preguntar = vi.fn(async () => ({ texto: "Hay 154 notebooks." }));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => preguntar }));
vi.mock("@/lib/agente-inventario.functions", () => ({ agenteInventario: {} }));

import { AsistenteChat } from "@/components/AsistenteChat";

it("una pregunta rápida se envía y muestra la respuesta, también si scrollIntoView devuelve una promesa", async () => {
  Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as Element["scrollIntoView"];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AsistenteChat />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Asistente" }));
  fireEvent.click(screen.getByText("¿Cuántos notebooks hay por estado?"));
  expect(await screen.findByText("Hay 154 notebooks.")).toBeTruthy();
  expect(preguntar).toHaveBeenCalledWith({
    data: { mensajes: [{ rol: "user", texto: "¿Cuántos notebooks hay por estado?" }] },
  });

  // Con la conversación en pantalla se puede volver a las preguntas sin perderla.
  expect(screen.queryByText("¿Qué equipos conviene renovar primero?")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Preguntas rápidas" }));
  fireEvent.click(screen.getByText("¿Qué equipos conviene renovar primero?"));
  await waitFor(() => expect(preguntar).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("¿Hay series repetidas o datos faltantes?")).toBeNull();
  expect(screen.getAllByText("Hay 154 notebooks.").length).toBeGreaterThan(0);
});
