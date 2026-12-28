-- Guarda qual conta a pagar/receber foi baixada pela conciliação, para o estorno poder reabri-la.
-- Aplicar ANTES de subir o backend novo. Só adiciona colunas opcionais: o backend antigo continua funcionando.
-- Sem FK de propósito: se a conta for excluída depois, o histórico da conciliação é mantido.
ALTER TABLE conciliacao ADD COLUMN IF NOT EXISTS conta_pagar_id UUID;
ALTER TABLE conciliacao ADD COLUMN IF NOT EXISTS conta_receber_id UUID;
