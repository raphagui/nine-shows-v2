import type { ProductionMode } from './production';

export type ArtistResponsibilityDefaults = {
  defaultProductionMode: ProductionMode;
  defaultProductionTeamId: string | null;
  defaultProducerPersonId: string | null;
  defaultFinanceMode: ProductionMode;
  defaultFinanceTeamId: string | null;
  defaultResponsibilityRevision: number;
};

export const NINE_ORG_SYSTEM_KEY = 'NINE' as const;

export type ResponsibilityTeam = { id: string; organizationName: string; isNineOrg: boolean };
export type ResponsibilityProducer = { personId: string; teamId: string; artistId: string };
export type ResponsibilityChoice = { mode: ProductionMode; teamId: string | null; producerPersonId?: string | null };

export function responsibilityModeForTeam(team: ResponsibilityTeam): ProductionMode {
  // E5/D03 + V98 R01: interna refere-se exclusivamente à organização canônica Nine (systemKey === 'NINE'),
  // nunca ao nome editável de exibição.
  return team.isNineOrg ? 'INTERNAL' : 'EXTERNAL';
}

export function isValidResponsibilityChoice(choice: ResponsibilityChoice, teams: readonly ResponsibilityTeam[]): boolean {
  if (choice.mode === 'UNASSIGNED' || choice.mode === 'NONE') return choice.teamId === null && !choice.producerPersonId;
  if (!choice.teamId) return false; // padrão operativo exige equipe explícita, nunca a primeira da lista
  const team = teams.find(t => t.id === choice.teamId);
  return !!team && responsibilityModeForTeam(team) === choice.mode;
}

export function isEligibleDefaultProducer(artistId: string, teamId: string | null, personId: string | null | undefined, producers: readonly ResponsibilityProducer[]): boolean {
  return !!teamId && !!personId && producers.some(p => p.artistId === artistId && p.teamId === teamId && p.personId === personId);
}

// A configuração é uma referência futura. Não se transfere caixa ou obrigações nem se reescreve show já criado.
// Vínculo revogado não bloqueia a negociação: o novo show fica a definir na responsabilidade inválida.
// Produtor revogado mantém a equipe legítima, mas não recebe nova atribuição.
export function materializeArtistResponsibilities(
  artistId: string,
  defaults: ArtistResponsibilityDefaults,
  teams: readonly ResponsibilityTeam[],
  producers: readonly ResponsibilityProducer[],
) {
  const production = { mode: defaults.defaultProductionMode, teamId: defaults.defaultProductionTeamId };
  const finance = { mode: defaults.defaultFinanceMode, teamId: defaults.defaultFinanceTeamId };
  const validProduction = isValidResponsibilityChoice(production, teams);
  const validFinance = isValidResponsibilityChoice(finance, teams);
  return {
    productionMode: validProduction ? production.mode : 'UNASSIGNED' as const,
    productionTeamId: validProduction ? production.teamId : null,
    productionResponsiblePersonId: validProduction && isEligibleDefaultProducer(artistId, production.teamId, defaults.defaultProducerPersonId, producers)
      ? defaults.defaultProducerPersonId : null,
    financeMode: validFinance ? finance.mode : 'UNASSIGNED' as const,
    financeTeamId: validFinance ? finance.teamId : null,
  };
}

export function canChangeResponsibilityTeam(nineAdmin: boolean, context: string | null, previousTeamId: string | null, nextTeamId: string | null): boolean {
  if (nineAdmin) return true;
  // Gestor local não substitui nem desconfigura a responsabilidade de outra equipe.
  return !!context && (!previousTeamId || previousTeamId === context) && (!nextTeamId || nextTeamId === context);
}
