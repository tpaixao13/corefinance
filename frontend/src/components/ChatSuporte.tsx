import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useEmpresa } from '../contexts/EmpresaContext';
import { authApi } from '../api/auth';
import { carregarChat } from '../lib/chatwoot';

/** Balão de atendimento, exibido nas telas internas. */
export default function ChatSuporte() {
  const { user } = useAuth();
  const { empresaAtiva } = useEmpresa();

  const id = user?.id;
  const nome = user?.nome;
  const email = user?.email;
  // SUPER_ADMIN não pertence a uma empresa: a selecionada no topo não é a dele
  const nomeEmpresa = user?.empresaId ? empresaAtiva?.nome : undefined;

  useEffect(() => {
    let ativo = true;
    carregarChat()
      .then((chat) => {
        if (ativo) chat.toggleBubbleVisibility('show');
      })
      .catch(() => {});

    return () => {
      ativo = false;
      window.$chatwoot?.toggleBubbleVisibility('hide');
    };
  }, []);

  useEffect(() => {
    if (!id || !nome || !email) return;
    let ativo = true;

    Promise.all([carregarChat(), authApi.chatIdentidade()])
      .then(([chat, { identifierHash }]) => {
        // Sem assinatura do backend, o chat funciona, mas como visitante anônimo
        if (!ativo || !identifierHash) return;
        chat.setUser(id, {
          name: nome,
          email,
          identifier_hash: identifierHash,
          ...(nomeEmpresa ? { company_name: nomeEmpresa } : {}),
        });
      })
      .catch(() => {});

    return () => {
      ativo = false;
    };
  }, [id, nome, email, nomeEmpresa]);

  return null;
}
