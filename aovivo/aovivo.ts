// AO VIVO (11 nov 2026): confere, a cada 10 minutos, qual transmissão cada canal oficial tem no ar.
// Lê só a página pública "ao vivo" de cada canal no YouTube e guarda o código do vídeo e o estado.
// Não baixa, não grava e não retransmite nada: quem exibe o vídeo é o player do próprio canal.
// Só responde a quem traz a chave do coletor (a mesma do agendador do banco).
import { createClient } from "jsr:@supabase/supabase-js@2";

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  const chave = req.headers.get("x-coletor") || "";
  if (!chave) return json({ ok: false }, 401);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: canais, error } = await sb.rpc("aovivo_confere_inicio", { p_chave: chave });
  if (error || !Array.isArray(canais)) return json({ ok: false }, 401);

  const res = await Promise.all(canais.map(async (c: { k: string; canal: string }) => {
    try {
      const r = await fetch(`https://www.youtube.com/channel/${c.canal}/live`, {
        headers: { "accept-language": "pt-BR,pt;q=0.9", "user-agent": "Mozilla/5.0 (compatible; arede.online-aovivo/1.0; +https://arede.online)" },
        redirect: "follow", signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) return { k: c.k, erro: "http " + r.status };
      const t = await r.text();
      // o código do vídeo no ar aparece em mais de um lugar da página; vale o primeiro que existir
      const canon = (t.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || "";
      const v = (canon.match(/watch\?v=([\w-]{11})$/) || t.match(/<meta property="og:url" content="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)
        || t.match(/"videoDetails":\{"videoId":"([\w-]{11})"/) || t.match(/<meta itemprop="identifier" content="([\w-]{11})"/)
        || t.match(/"currentVideoEndpoint":\{.{0,400}?"watchEndpoint":\{"videoId":"([\w-]{11})"/) || [])[1];
      const ehCanal = canon.includes("/channel/") || /<meta property="og:url" content="https:\/\/www\.youtube\.com\/channel\//.test(t);
      if (!v && !ehCanal) return { k: c.k, erro: "pagina inesperada", kb: Math.round(t.length / 1024), titulo: ((t.match(/<title>([^<]*)/) || [])[1] || "").slice(0, 60),
        marcas: ["LOGIN_REQUIRED", "ytInitialData", "ytInitialPlayerResponse", "currentVideoEndpoint", '"isLive":true', "playabilityStatus"].filter((m) => t.includes(m)).join(","),
        status: ((t.match(/"playabilityStatus":\{"status":"([A-Z_]+)"/) || [])[1] || "") };   // consentimento ou bloqueio: não mexe no que está guardado
      if (!v) return { k: c.k, video: null, estado: "fora" };
      const estado = /"isUpcoming":true/.test(t) || /LIVE_STREAM_OFFLINE/.test(t) ? "agendado" : /"isLive":true/.test(t) ? "aovivo" : "fora";
      // 21/11 (Amanda): o que está passando e quando começou (ou começa). Vêm da mesma página, sem outra consulta.
      const ent = (x: string) => x.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
      // o título aparece em lugares diferentes conforme a página (agendada ou no ar); vale o primeiro que existir
      const js = (x: string) => { try { return JSON.parse('"' + x + '"'); } catch { return ""; } };
      const bruto = (t.match(/<meta name="title" content="([^"]{1,300})"/) || [])[1] ? ent((t.match(/<meta name="title" content="([^"]{1,300})"/) || [])[1])
        : (t.match(/<meta property="og:title" content="([^"]{1,300})"/) || [])[1] ? ent((t.match(/<meta property="og:title" content="([^"]{1,300})"/) || [])[1])
        : js((t.match(new RegExp('"videoDetails":\\{"videoId":"' + v + '","title":"((?:[^"\\\\]|\\\\.){1,400})"')) || [])[1] || "")
          || js((t.match(/"videoPrimaryInfoRenderer":\{"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.){1,400})"/) || [])[1] || "");
      const titulo = estado === "fora" ? "" : String(bruto || "").trim().slice(0, 140);
      const tdbg = estado !== "fora" && !titulo ? ["og:title", '"videoDetails"', "videoPrimaryInfoRenderer", '"title":{"runs"', '"title":{"simpleText"', "liveBroadcastDetails", "startTimestamp", '"isLiveNow"', v].filter((m) => t.includes(m)).join(",") + " kb" + Math.round(t.length / 1024) : undefined;
      const prog = (t.match(/"scheduledStartTime":"(\d{9,11})"/) || [])[1];
      const comecou = (t.match(/"startTimestamp":"(\d{4}-\d{2}-\d{2}T[^"]{1,30})"/) || [])[1] || "", marcado = prog ? new Date(Number(prog) * 1000).toISOString() : "";
      const ini = estado === "agendado" ? (marcado || comecou) : (comecou || marcado);
      return { k: c.k, video: estado === "fora" ? null : v, estado, titulo, inicio: estado === "fora" ? "" : ini, tdbg, via: canon.includes("watch") ? "canon" : "dados" };
    } catch (e) { return { k: c.k, erro: String(e).slice(0, 80) }; }
  }));

  // 30/11 (Amanda): com a chave gratuita da YouTube Data API (segredo YOUTUBE_API_KEY), a conferência fica certa:
  // o estado, o título e o horário vêm da API (1 consulta para todos os vídeos achados), e o canal cuja página não abriu
  // é conferido pelos últimos envios do próprio canal (2 consultas). Fica bem abaixo da cota grátis de 10.000 por dia.
  const KEY = Deno.env.get("YOUTUBE_API_KEY") || "";
  if (KEY) {
    try {
      const api = async (path: string) => { const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}&key=${KEY}`, { signal: AbortSignal.timeout(15000) }); return r.ok ? r.json() : null; };
      const canalDe = Object.fromEntries(canais.map((c: { k: string; canal: string }) => [c.k, c.canal]));
      const cand: Record<string, string[]> = {};
      for (const x of res as any[]) {
        if (x.video) cand[x.k] = [x.video];
        else if ("erro" in x && /^UC[\w-]{22}$/.test(canalDe[x.k] || "")) {
          const pl = await api(`playlistItems?part=contentDetails&maxResults=5&playlistId=UU${canalDe[x.k].slice(2)}`);
          cand[x.k] = (pl?.items || []).map((i: any) => i.contentDetails?.videoId).filter(Boolean);
        }
      }
      const ids = [...new Set(Object.values(cand).flat())], por: Record<string, any> = {};
      for (let j = 0; j < ids.length && j < 200; j += 50) {   // até 50 vídeos por consulta (1 unidade da cota cada)
        const vs = await api(`videos?part=snippet,liveStreamingDetails&id=${ids.slice(j, j + 50).join(",")}`);
        for (const v of vs?.items || []) por[v.id] = v;
      }
      for (let i = 0; i < res.length; i++) {
        const x: any = res[i], l = (cand[x.k] || []).map((id) => por[id]).filter(Boolean);
        if (!l.length) continue;
        const vivo = l.find((v: any) => v.snippet?.liveBroadcastContent === "live");
        const prox = l.filter((v: any) => v.snippet?.liveBroadcastContent === "upcoming").sort((a: any, b: any) => String(a.liveStreamingDetails?.scheduledStartTime).localeCompare(String(b.liveStreamingDetails?.scheduledStartTime)))[0];
        const v = vivo || prox;
        (res as any[])[i] = v ? { k: x.k, video: v.id, estado: vivo ? "aovivo" : "agendado", titulo: String(v.snippet?.title || "").slice(0, 140),
            inicio: (vivo ? v.liveStreamingDetails?.actualStartTime : v.liveStreamingDetails?.scheduledStartTime) || "", via: "api" }
          : { k: x.k, video: null, estado: "fora", titulo: "", inicio: "", via: "api" };
      }
    } catch (_e) { /* sem resposta da API: vale a leitura da página */ }
  }

  const bons = res.filter((x) => !("erro" in x));
  const { data: n } = await sb.rpc("aovivo_grava", { p_chave: chave, p_dados: bons });
  return json({ ok: true, gravados: n ?? 0, res });
});
