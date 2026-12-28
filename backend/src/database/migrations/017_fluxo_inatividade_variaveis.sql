-- Fluxos de atendimento: respostas guardadas e espera por inatividade.
-- Aplicar ANTES de subir o backend novo. Só adiciona colunas com valor padrão.
ALTER TABLE fluxo_sessao ADD COLUMN IF NOT EXISTS variaveis JSONB NOT NULL DEFAULT '{}';
ALTER TABLE fluxo_sessao ADD COLUMN IF NOT EXISTS espera_ate TIMESTAMPTZ;
ALTER TABLE fluxo_sessao ADD COLUMN IF NOT EXISTS lembrado BOOLEAN NOT NULL DEFAULT false;
