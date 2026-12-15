import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NOMES_DE_ICONE, Icone } from "../icones/Icone.tsx";
import { MemoryRouter } from "react-router";
import { linkDoProblema } from "../dados/problema.ts";
import { violacoesDeAcessibilidade } from "../test/acessibilidade.ts";
import { Aviso } from "./Aviso.tsx";
import { Botao } from "./Botao.tsx";
import { Chip } from "./Chip.tsx";
import { ReportarProblema } from "./ReportarProblema.tsx";

afterEach(cleanup);

function ChipControlado() {
  const [ligado, setLigado] = useState(false);
  return <Chip rotulo="Moto" selecionado={ligado} aoAlternar={() => setLigado((v) => !v)} />;
}

describe("Chip", () => {
  it("alterna aria-pressed e mostra o check só quando selecionado", async () => {
    render(<ChipControlado />);
    const chip = screen.getByRole("button", { name: "Moto" });
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    expect(chip.querySelector("svg")).toBeNull();
    await userEvent.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(chip.querySelector("svg")).not.toBeNull();
  });

  it("desabilitado continua focável, mantém o check e não alterna", async () => {
    const aoAlternar = vi.fn();
    render(<Chip rotulo="Moto" selecionado desabilitado aoAlternar={aoAlternar} />);
    const chip = screen.getByRole("button", { name: "Moto" });
    expect(chip.getAttribute("aria-disabled")).toBe("true");
    expect(chip.querySelector("svg")).not.toBeNull();
    await userEvent.tab();
    expect(document.activeElement).toBe(chip);
    await userEvent.click(chip);
    expect(aoAlternar).not.toHaveBeenCalled();
  });

  it("não tem violações do axe", async () => {
    const { container } = render(<ChipControlado />);
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });
});

describe("Botao", () => {
  it("é type=button por padrão e o ícone não entra no nome acessível", () => {
    render(<Botao icone="compartilhar">Compartilhar</Botao>);
    const botao = screen.getByRole("button", { name: "Compartilhar" });
    expect(botao.getAttribute("type")).toBe("button");
  });

  it("desabilitado vira aria-disabled, continua focável e não dispara o clique", async () => {
    const aoClicar = vi.fn();
    render(
      <Botao disabled onClick={aoClicar}>
        Ver no mapa
      </Botao>,
    );
    const botao = screen.getByRole("button", { name: "Ver no mapa" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.hasAttribute("disabled")).toBe(false);
    await userEvent.tab();
    expect(document.activeElement).toBe(botao);
    await userEvent.click(botao);
    await userEvent.keyboard("{Enter}");
    expect(aoClicar).not.toHaveBeenCalled();
  });

  it("habilitado dispara o clique e não tem violações do axe", async () => {
    const aoClicar = vi.fn();
    const { container } = render(<Botao onClick={aoClicar}>Ver no mapa</Botao>);
    await userEvent.click(screen.getByRole("button", { name: "Ver no mapa" }));
    expect(aoClicar).toHaveBeenCalledTimes(1);
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });
});

describe("Icone", () => {
  it.each(NOMES_DE_ICONE)("%s existe no Figma exportado e usa currentColor", (nome) => {
    const { container } = render(<Icone nome={nome} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.innerHTML).toContain("currentColor");
    expect(svg?.innerHTML).not.toContain("#212121");
  });
});

describe("Aviso", () => {
  it.each(["limitacao", "informacao"] as const)("%s tem ícone, texto e papel de nota, sem violações do axe", async (tipo) => {
    const { container } = render(
      <MemoryRouter>
        <Aviso tipo={tipo} entenda>
          Muito furto não chega à polícia.
        </Aviso>
      </MemoryRouter>,
    );
    const nota = screen.getByRole("note");
    expect(nota.textContent).toContain("Muito furto não chega à polícia.");
    expect(nota.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Entenda os dados" }).getAttribute("href")).toBe("/sobre");
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });

  it("sem entenda não mostra link", () => {
    render(<Aviso>Texto</Aviso>);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("Reportar problema", () => {
  const area = { tipo: "area", celula: "88a8100cc7fffff", filtros: "roubos e furtos de moto", consulta: "veiculo=moto", atualizadoAte: "2026-09-30" } as const;

  it("monta a issue com template, título e contexto da área", () => {
    const url = new URL(linkDoProblema(area));
    expect(url.origin + url.pathname).toBe("https://github.com/moraesvictor/mapa-roubo-veiculos-sp/issues/new");
    expect(url.searchParams.get("template")).toBe("problema-no-dado.yml");
    expect(url.searchParams.get("title")).toBe("Problema no dado: área 88a8100cc7fffff");
    expect(url.searchParams.get("contexto")).toBe("Área (célula H3): 88a8100cc7fffff\nFiltros: roubos e furtos de moto\nConsulta: veiculo=moto\nDados até: 30/09/2026");
  });

  it("monta a issue do modelo", () => {
    const url = new URL(linkDoProblema({ tipo: "modelo", veiculo: "moto", familia: "HONDA CG 160", nome: "Honda CG 160", atualizadoAte: "2026-09-30" }));
    expect(url.searchParams.get("title")).toBe("Problema no dado: Honda CG 160 (moto)");
    expect(url.searchParams.get("contexto")).toContain("Família: HONDA CG 160");
  });

  it("abre em nova aba, avisa isso e não tem violações do axe", async () => {
    const { container } = render(<ReportarProblema contexto={area} />);
    const link = screen.getByRole("link", { name: "Reportar problema neste dado" });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noreferrer");
    const descricao = document.getElementById(link.getAttribute("aria-describedby") ?? "");
    expect(descricao?.textContent).toBe("Abre o GitHub em nova aba. Não escreva dados pessoais lá.");
    expect(await violacoesDeAcessibilidade(container)).toEqual([]);
  });
});
