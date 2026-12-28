-- Construtor de fluxos de atendimento (robô do Chatwoot)
CREATE TABLE IF NOT EXISTS fluxo_atendimento (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          VARCHAR(120) NOT NULL,
  rascunho      JSONB NOT NULL,
  publicado     JSONB,
  ativo         BOOLEAN NOT NULL DEFAULT false,
  publicado_em  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Só um fluxo pode estar no ar por vez
CREATE UNIQUE INDEX IF NOT EXISTS idx_fluxo_atendimento_ativo ON fluxo_atendimento(ativo) WHERE ativo;

-- Em que ponto do fluxo cada conversa está. Guarda uma cópia do fluxo publicado,
-- para uma nova publicação não quebrar as conversas em andamento.
CREATE TABLE IF NOT EXISTS fluxo_sessao (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conta_chatwoot    INTEGER NOT NULL,
  conversa_id       INTEGER NOT NULL,
  definicao         JSONB NOT NULL,
  no_atual          VARCHAR(60),
  menu_mensagem_id  VARCHAR(30),
  tentativas        INTEGER NOT NULL DEFAULT 0,
  ativa             BOOLEAN NOT NULL DEFAULT true,
  nome_contato      VARCHAR(200),
  eventos           JSONB NOT NULL DEFAULT '[]',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fluxo_sessao_conversa UNIQUE (conta_chatwoot, conversa_id)
);

ALTER TYPE auditoria_log_acao_enum ADD VALUE IF NOT EXISTS 'PUBLICACAO_FLUXO';
ALTER TYPE auditoria_log_acao_enum ADD VALUE IF NOT EXISTS 'DESATIVACAO_FLUXO';
ALTER TYPE auditoria_log_acao_enum ADD VALUE IF NOT EXISTS 'EXCLUSAO_FLUXO';
