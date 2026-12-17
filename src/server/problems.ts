export class Problem extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const unauthorized = () => new Problem(401, 'Entre novamente para continuar.');
export const forbidden = () => new Problem(403, 'Você não tem acesso a esta ação neste ambiente.');
export const missing = () => new Problem(404, 'Cadastro não encontrado neste ambiente.');
export const changed = () => new Problem(409, 'Este cadastro mudou. Atualize a página antes de tentar salvar.');
