export async function safeReadJsonResponse<T = unknown>(
  res: Response,
  fallbackError = 'Não foi possível interpretar a resposta do servidor.'
): Promise<T> {
  if (res.status === 204) {
    return undefined as T;
  }

  const rawText = await res.text().catch(() => '');
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`${fallbackError} (HTTP ${res.status})`);
    }
    return {} as T;
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const looksLikeHtml =
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<HTML') ||
    (trimmed.startsWith('<') && contentType.includes('text/html'));

  if (looksLikeHtml) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `O servidor demorou para responder ou reiniciou durante a operação (HTTP ${res.status}). Tente novamente em alguns segundos.`
      );
    }
    throw new Error(
      `O servidor retornou uma página HTML inesperada em vez de JSON (HTTP ${res.status}). Recarregue a página ou tente novamente em instantes.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    if (!res.ok) {
      throw new Error(`${fallbackError} (HTTP ${res.status})`);
    }
    throw new Error(fallbackError);
  }
}
