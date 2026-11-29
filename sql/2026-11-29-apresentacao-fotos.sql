-- 29/11/2026 (Amanda): perfis, páginas e comunidades escolhem como as publicações aparecem: em cartões (como o Início)
-- ou em fotos (até 3 destaques na primeira linha e a grade irregular com foto, título e o começo do texto).
-- Pessoa: conta_dados, chave "apresentacao" ({vista, destaques}); público pelo perfil_vitrine, mesmo com perfil privado
-- (publicações seguem públicas). Página e comunidade: colunas próprias, só a dona muda.
alter table public.paginas add column if not exists vista text not null default 'cartoes';
alter table public.paginas add column if not exists destaques text[] not null default '{}';
alter table public.paginas drop constraint if exists paginas_vista_check;
alter table public.paginas add constraint paginas_vista_check check (vista in ('cartoes','fotos') and cardinality(destaques) <= 3);
alter table public.comunidades add column if not exists vista text not null default 'cartoes';
alter table public.comunidades add column if not exists destaques text[] not null default '{}';
alter table public.comunidades drop constraint if exists comunidades_vista_check;
alter table public.comunidades add constraint comunidades_vista_check check (vista in ('cartoes','fotos') and cardinality(destaques) <= 3);

alter table public.conta_dados drop constraint conta_dados_chave_check;
alter table public.conta_dados add constraint conta_dados_chave_check check (chave = any (array['liked','saved','savedIn','pastas','secoes','shared','follow','pollVote','support','formalDone','rsvp','help','inscr','vitrine','canaisSalvos','aprendido','passaporte','interesses','orgsVisiveis','publico','filt','ord','regiao','perto','origens','pais','localAuto','lixPastas','apresentacao']));

create or replace function privado.apres_destaques(p jsonb) returns text[] language sql immutable set search_path to '' as $$
  select coalesce(array(select left(e #>> '{}', 80) from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) e
    where jsonb_typeof(e) in ('string','number') limit 3), '{}') $$;

create or replace function public.pagina_apresentacao(p_pagina uuid, p_vista text, p_destaques jsonb default '[]')
 returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  if p_vista not in ('cartoes','fotos') then raise exception 'valor: escolha Cartões ou Fotos'; end if;
  update public.paginas set vista = p_vista, destaques = privado.apres_destaques(p_destaques) where id = p_pagina and dono = auth.uid();
  if not found then raise exception 'valor: página não encontrada'; end if;
  return jsonb_build_object('vista', p_vista, 'destaques', to_jsonb(privado.apres_destaques(p_destaques)));
end $function$;

create or replace function public.comunidade_apresentacao(p_comunidade uuid, p_vista text, p_destaques jsonb default '[]')
 returns jsonb language plpgsql security definer set search_path to '' as $function$
begin
  if p_vista not in ('cartoes','fotos') then raise exception 'valor: escolha Cartões ou Fotos'; end if;
  if privado.cmn_papel(p_comunidade, auth.uid()) is distinct from 'dona' then raise exception 'valor: só a dona da comunidade muda isso'; end if;
  update public.comunidades set vista = p_vista, destaques = privado.apres_destaques(p_destaques), editada_em = now() where id = p_comunidade;
  return jsonb_build_object('vista', p_vista, 'destaques', to_jsonb(privado.apres_destaques(p_destaques)));
end $function$;

revoke all on function public.pagina_apresentacao(uuid, text, jsonb), public.comunidade_apresentacao(uuid, text, jsonb) from public, anon;
grant execute on function public.pagina_apresentacao(uuid, text, jsonb), public.comunidade_apresentacao(uuid, text, jsonb) to authenticated;

create or replace function public.perfil_vitrine(p_user uuid)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare p record; v jsonb; a jsonb; pub boolean;
begin
  if p_user is null then return null; end if;
  select id, selos, colaborador, foto, usuario, capa into p from public.perfis where id = p_user;
  if not found or privado.apagando(p_user) then return null; end if;
  select valor into v from public.conta_dados where user_id = p_user and chave = 'vitrine';
  select valor into a from public.conta_dados where user_id = p_user and chave = 'apresentacao';
  pub := (v is not null and jsonb_typeof(v) = 'object' and (v -> 'publico') = 'true'::jsonb) or privado.vinculo(auth.uid(), p_user);
  return jsonb_build_object(
    'foto', p.foto, 'capa', p.capa, 'usuario', p.usuario, 'selos', to_jsonb(coalesce(p.selos, '{}')), 'colaborador', coalesce(p.colaborador, false), 'publico', pub,
    'apresentacao', jsonb_build_object('vista', case when jsonb_typeof(a) = 'object' and a ->> 'vista' = 'fotos' then 'fotos' else 'cartoes' end,
        'destaques', to_jsonb(privado.apres_destaques(case when jsonb_typeof(a) = 'object' then a -> 'destaques' end))),
    'interesses', case when pub and jsonb_typeof(v -> 'interesses') = 'array' then
        (select coalesce(jsonb_agg(left(e #>> '{}', 40)), '[]'::jsonb) from (select e from jsonb_array_elements(v -> 'interesses') e where jsonb_typeof(e) = 'string' limit 5) z) else '[]'::jsonb end,
    'comunidades', case when pub and jsonb_typeof(v -> 'comunidades') = 'array' then
        (select coalesce(jsonb_agg(left(e #>> '{}', 60)), '[]'::jsonb) from (select e from jsonb_array_elements(v -> 'comunidades') e where jsonb_typeof(e) = 'string' limit 12) z) else '[]'::jsonb end,
    'redes', case when pub then public.perfil_vitrine_redes_limpa(v -> 'redes') else '[]'::jsonb end);
end $function$;

create or replace function public.comunidades_lista()
 returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'tema', c.tema, 'sobre', c.sobre, 'entrada', c.entrada, 'regras', c.regras, 'capa', c.capa, 'foto', c.foto,
    'vista', c.vista, 'destaques', to_jsonb(c.destaques),
    'criada_em', c.criada_em, 'apagar_em', c.apagar_em, 'dona', c.dona, 'dona_nome', (select nome from public.perfis where id = c.dona),
    'membros', (select count(*) from public.comunidade_membros m where m.comunidade_id = c.id and m.status = 'ativo'),
    'pendentes', case when privado.cmn_papel(c.id, auth.uid()) in ('dona','moderadora') then (select count(*) from public.comunidade_membros m where m.comunidade_id = c.id and m.status = 'pendente') end,
    'posts', (select count(*) from public.comunidade_posts p where p.comunidade_id = c.id and p.status = 'publicado'),
    'eu', (select jsonb_build_object('papel', m.papel, 'status', m.status) from public.comunidade_membros m where m.comunidade_id = c.id and m.user_id = auth.uid()))
    order by c.criada_em desc), '[]'::jsonb)
  from public.comunidades c
  where (c.status = 'ativa' and c.apagar_em is null) or c.dona = auth.uid()
$function$;
