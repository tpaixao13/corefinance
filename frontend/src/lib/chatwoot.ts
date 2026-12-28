// Integração com o widget de chat do Chatwoot.
// O websiteToken é público (fica visível no navegador). A chave HMAC fica só no backend.
const BASE_URL = 'https://chat.corefinance.com.br';
const WEBSITE_TOKEN = 'AA755XRWqQUxubjQ4EpL6KKH';

interface DadosUsuarioChat {
  name: string;
  email: string;
  identifier_hash: string;
  company_name?: string;
}

interface ChatwootWidget {
  setUser: (identificador: string, dados: DadosUsuarioChat) => void;
  reset: () => void;
  toggleBubbleVisibility: (estado: 'show' | 'hide') => void;
}

declare global {
  interface Window {
    $chatwoot?: ChatwootWidget;
    chatwootSDK?: { run: (config: { websiteToken: string; baseUrl: string }) => void };
    chatwootSettings?: Record<string, unknown>;
  }
}

let carregamento: Promise<ChatwootWidget> | null = null;

/** Carrega o widget uma única vez e resolve quando ele estiver pronto. */
export function carregarChat(): Promise<ChatwootWidget> {
  if (carregamento) return carregamento;

  carregamento = new Promise<ChatwootWidget>((resolve, reject) => {
    window.chatwootSettings = { position: 'right', type: 'standard', locale: 'pt_BR' };
    window.addEventListener(
      'chatwoot:ready',
      () => {
        if (window.$chatwoot) resolve(window.$chatwoot);
      },
      { once: true },
    );

    const script = document.createElement('script');
    script.src = `${BASE_URL}/packs/js/sdk.js`;
    script.async = true;
    script.onload = () =>
      window.chatwootSDK?.run({ websiteToken: WEBSITE_TOKEN, baseUrl: BASE_URL });
    script.onerror = () => {
      script.remove();
      carregamento = null; // permite nova tentativa
      reject(new Error('Não foi possível carregar o chat'));
    };
    document.body.appendChild(script);
  });

  return carregamento;
}

/** Encerra a sessão do chat, para o próximo usuário do navegador não ver a conversa. */
export function encerrarChat(): void {
  try {
    window.$chatwoot?.reset();
  } catch {
    // Falha no chat nunca deve impedir o logout
  }
}
