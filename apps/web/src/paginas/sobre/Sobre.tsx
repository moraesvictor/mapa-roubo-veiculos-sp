import { faixaDoPeriodo, K_MINIMO, LOTE, ROTULOS_DOS_PERIODOS, RespostaSobre } from "@mapa/core";
import { useEffect } from "react";
import { ErroDeCarregamento } from "../../componentes/ErroDeCarregamento.tsx";
import { useRecurso } from "../../dados/api.ts";
import { Icone } from "../../icones/Icone.tsx";
import estilos from "./Sobre.module.css";

const PERIODOS = ["madrugada", "manha", "tarde", "noite"] as const;
const REMOVIDOS = ["Placa do veículo", "Número da casa ou do prédio", "CEP", "Número do boletim de ocorrência", "Coordenada exata do local"];

const numero = (n: number) => n.toLocaleString("pt-BR");
const data = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

function TextoDaFonte({ fonte }: { fonte: string }) {
  const partes = fonte.split(/(https?:\/\/[^\s)]+)/);
  return (
    <>
      {partes.map((parte, i) =>
        /^https?:\/\//.test(parte) ? (
          <a key={i} href={parte} target="_blank" rel="noreferrer">
            {parte}
            <span className="so-leitor-de-tela"> (abre em outra aba)</span>
          </a>
        ) : (
          parte
        ),
      )}
    </>
  );
}

function Conteudo({ dados }: { dados: RespostaSobre }) {
  const { foraDoMapa, periodo } = dados;
  const noMapa = dados.ocorrencias - foraDoMapa.total;
  const somaDosMotivos = foraDoMapa.semCoordenada + foraDoMapa.vedadas + foraDoMapa.lotes + foraDoMapa.pontoGenerico;

  return (
    <>
      <section className={estilos.bloco} aria-labelledby="sobre-fonte">
        <h2 id="sobre-fonte">De onde vêm os dados</h2>
        <dl className={estilos.fatos}>
          <div>
            <dt>Fonte</dt>
            <dd>
              <TextoDaFonte fonte={dados.fonte} />
            </dd>
          </div>
          <div>
            <dt>Período</dt>
            <dd>
              De {data(dados.desde)} até {data(dados.atualizadoAte)}
            </dd>
          </div>
          <div>
            <dt>Atualizado até</dt>
            <dd>{data(dados.atualizadoAte)}</dd>
          </div>
          <div>
            <dt>Processado em</dt>
            <dd>{data(dados.processadoEm)}</dd>
          </div>
        </dl>
        <p className={estilos.nota}>Os dados são públicos e vêm da Secretaria da Segurança Pública de São Paulo. Incluímos só roubos e furtos de carros e motos na cidade de São Paulo.</p>
      </section>

      <section className={estilos.bloco} aria-labelledby="sobre-contagem">
        <h2 id="sobre-contagem">Quantos registros entram e quantos ficam fora do mapa</h2>
        <table className={estilos.tabela}>
          <caption className="so-leitor-de-tela">Registros usados e registros que ficam fora do mapa</caption>
          <tbody>
            <tr>
              <th scope="row">Registros usados no total</th>
              <td>{numero(dados.ocorrencias)}</td>
            </tr>
            <tr>
              <th scope="row">Aparecem no mapa</th>
              <td>{numero(noMapa)}</td>
            </tr>
            <tr className={estilos.destaque}>
              <th scope="row">Ficam fora do mapa</th>
              <td>{numero(foraDoMapa.total)}</td>
            </tr>
            <tr>
              <th scope="row" className={estilos.recuo}>
                Sem localização válida
              </th>
              <td>{numero(foraDoMapa.semCoordenada)}</td>
            </tr>
            <tr>
              <th scope="row" className={estilos.recuo}>
                Endereço não divulgado pela SSP
              </th>
              <td>{numero(foraDoMapa.vedadas)}</td>
            </tr>
            <tr>
              <th scope="row" className={estilos.recuo}>
                Registros em lote
              </th>
              <td>{numero(foraDoMapa.lotes)}</td>
            </tr>
            <tr>
              <th scope="row" className={estilos.recuo}>
                Ponto genérico em rua ou rodovia longa
              </th>
              <td>{numero(foraDoMapa.pontoGenerico)}</td>
            </tr>
          </tbody>
        </table>
        {somaDosMotivos > foraDoMapa.total && <p className={estilos.nota}>Um mesmo registro pode ter mais de um motivo, por isso a soma dos motivos passa do total fora do mapa.</p>}
        <p>Quem fica fora do mapa continua contando nos totais da cidade e no ranking de modelos.</p>
      </section>

      <section className={estilos.bloco} aria-labelledby="sobre-lotes">
        <h2 id="sobre-lotes">Registros em lote</h2>
        <p>
          Quando muitos registros aparecem no mesmo endereço em poucos dias, é provável que tenham sido registrados juntos, de uma vez. Nesse caso, o endereço pode não ser o lugar onde o veículo foi levado, então separamos esses registros.
        </p>
        <p>
          A regra: {LOTE.minimo} ou mais registros com o mesmo endereço e a mesma delegacia, com pelo menos {Math.round(LOTE.fracao * 100)}% deles dentro de {LOTE.janelaDias} dias. Nesta atualização, {numero(foraDoMapa.lotes)}{" "}
          {foraDoMapa.lotes === 1 ? "registro entrou" : "registros entraram"} nessa regra.
        </p>
        <ul className={estilos.lista}>
          <li>
            <Icone nome="fechar" tamanho={20} /> Ficam fora do mapa, das zonas de concentração e da consulta por rua.
          </li>
          <li>
            <Icone nome="check" tamanho={20} /> Continuam no ranking de modelos e nos totais.
          </li>
        </ul>
      </section>

      <section className={estilos.bloco} aria-labelledby="sobre-ponto-generico">
        <h2 id="sobre-ponto-generico">Ponto genérico em rua ou rodovia longa</h2>
        <p>
          Às vezes a SSP põe no mesmo ponto registros com números muito distantes da mesma via, como o km 17 e o km 26 de uma rodovia. Esse ponto representa a via inteira, não o lugar do registro. Quando os números no mesmo ponto ficam a mais de 2 km um do outro, o registro sai do mapa.
          Nesta atualização, {numero(foraDoMapa.pontoGenerico)} {foraDoMapa.pontoGenerico === 1 ? "registro entrou" : "registros entraram"} nessa regra.
        </p>
        <ul className={estilos.lista}>
          <li>
            <Icone nome="fechar" tamanho={20} /> Ficam fora do mapa, das zonas de concentração e da contagem por trecho de rua.
          </li>
          <li>
            <Icone nome="check" tamanho={20} /> Continuam no ranking de modelos e nos totais.
          </li>
        </ul>
      </section>

      <section className={estilos.bloco} aria-labelledby="sobre-privacidade">
        <h2 id="sobre-privacidade">O que tiramos pra proteger as pessoas</h2>
        <p>Antes de guardar qualquer coisa, apagamos:</p>
        <ul className={estilos.marcadores}>
          {REMOVIDOS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>
          <strong>Localização aproximada.</strong> Cada registro vira uma área em forma de hexágono de cerca de 1 km. O mapa mostra a área, nunca o ponto exato.
        </p>
        <p>
          <strong>Números pequenos ficam escondidos.</strong> Quando uma conta dá menos de {K_MINIMO}, mostramos &quot;menos de {K_MINIMO}&quot; no lugar do número, pra ninguém ser identificado.
        </p>
      </section>

      <section className={estilos.bloco} aria-labelledby="sobre-periodos">
        <h2 id="sobre-periodos">Períodos do dia</h2>
        <p>A SSP não publica os horários que usa pra cada período do dia. Por isso, os limites abaixo foram definidos por este projeto:</p>
        <table className={estilos.tabela}>
          <caption className="so-leitor-de-tela">Horários de cada período do dia</caption>
          <thead>
            <tr>
              <th scope="col">Período</th>
              <th scope="col">Horário</th>
            </tr>
          </thead>
          <tbody>
            {PERIODOS.map((p) => (
              <tr key={p}>
                <th scope="row">{ROTULOS_DOS_PERIODOS[p]}</th>
                <td>{faixaDoPeriodo(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className={estilos.marcadores}>
          <li>{numero(periodo.calculado)} registros têm a hora no boletim, e o período foi calculado por ela.</li>
          <li>{numero(periodo.rotuloDaSsp)} registros não têm a hora, só o período informado pela SSP.</li>
          <li>{numero(periodo.horaIncerta)} registros não têm nem hora nem período e aparecem como &quot;hora incerta&quot;.</li>
        </ul>
      </section>

      <section className={estilos.bloco} aria-labelledby="sobre-limites">
        <h2 id="sobre-limites">Limitações</h2>
        <ul className={estilos.marcadores}>
          <li>
            <strong>Muita coisa não é registrada.</strong> Muitos furtos não viram boletim de ocorrência, então os números ficam abaixo da realidade.
          </li>
          <li>
            <strong>Mais veículos, mais registros.</strong> Lugares com mais movimento e modelos mais vendidos aparecem mais, sem que isso signifique mais risco.
          </li>
          <li>
            <strong>Modelo nem sempre identificado.</strong> {numero(dados.modeloNaoIdentificado)} registros não informam o modelo do veículo.
          </li>
          <li>
            <strong>O endereço é o que está no boletim.</strong> Ele pode ser aproximado ou ter sido preenchido com erro.
          </li>
        </ul>
        <p className={estilos.nota}>Versão do processamento: {dados.versaoDoPipeline}</p>
      </section>
    </>
  );
}

export function Sobre() {
  const sobre = useRecurso("/v1/sobre", RespostaSobre);

  useEffect(() => {
    document.title = "Sobre os dados · Ocorrências de veículos em SP";
  }, []);

  return (
    <article className={estilos.pagina}>
      <h1>Sobre os dados</h1>
      <p className={estilos.apoio}>De onde vêm os números, o que fica de fora e quais são os limites.</p>
      {sobre?.estado === "erro" ? (
        <ErroDeCarregamento {...sobre} mensagem="Não deu pra carregar as informações sobre os dados agora." className={estilos.erro} />
      ) : sobre?.estado === "pronto" ? (
        sobre.dados.ocorrencias === 0 ? (
          <p className={estilos.aviso}>Ainda não há dados processados. Volte depois da próxima atualização.</p>
        ) : (
          <Conteudo dados={sobre.dados} />
        )
      ) : (
        <p className={estilos.aviso} role="status">
          Carregando informações sobre os dados…
        </p>
      )}
    </article>
  );
}
