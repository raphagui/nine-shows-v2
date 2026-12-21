export type BrazilState = { code: string; name: string };

export const BRAZIL_STATES: readonly BrazilState[] = [
  { code: 'AC', name: 'Acre' },
  { code: 'AL', name: 'Alagoas' },
  { code: 'AP', name: 'Amapá' },
  { code: 'AM', name: 'Amazonas' },
  { code: 'BA', name: 'Bahia' },
  { code: 'CE', name: 'Ceará' },
  { code: 'DF', name: 'Distrito Federal' },
  { code: 'ES', name: 'Espírito Santo' },
  { code: 'GO', name: 'Goiás' },
  { code: 'MA', name: 'Maranhão' },
  { code: 'MT', name: 'Mato Grosso' },
  { code: 'MS', name: 'Mato Grosso do Sul' },
  { code: 'MG', name: 'Minas Gerais' },
  { code: 'PA', name: 'Pará' },
  { code: 'PB', name: 'Paraíba' },
  { code: 'PR', name: 'Paraná' },
  { code: 'PE', name: 'Pernambuco' },
  { code: 'PI', name: 'Piauí' },
  { code: 'RJ', name: 'Rio de Janeiro' },
  { code: 'RN', name: 'Rio Grande do Norte' },
  { code: 'RS', name: 'Rio Grande do Sul' },
  { code: 'RO', name: 'Rondônia' },
  { code: 'RR', name: 'Roraima' },
  { code: 'SC', name: 'Santa Catarina' },
  { code: 'SP', name: 'São Paulo' },
  { code: 'SE', name: 'Sergipe' },
  { code: 'TO', name: 'Tocantins' },
] as const;

export const COMMON_COUNTRIES: readonly string[] = [
  'Brasil',
  'Portugal',
  'Argentina',
  'Uruguai',
  'Paraguai',
  'Chile',
  'Colômbia',
  'México',
  'Estados Unidos',
  'Canadá',
  'Espanha',
  'França',
  'Reino Unido',
  'Alemanha',
  'Itália',
  'Suíça',
  'Japão',
] as const;

// Catálogo local offline (sem chamadas externas) com capitais, principais polos de eventos e cidades fictícias do laboratório.
export const BRAZIL_CITIES_BY_UF: Readonly<Record<string, readonly string[]>> = {
  AC: ['Rio Branco', 'Cruzeiro do Sul'],
  AL: ['Maceió', 'Arapiraca', 'Maragogi'],
  AP: ['Macapá', 'Santana'],
  AM: ['Manaus', 'Parintins', 'Itacoatiara'],
  BA: ['Salvador', 'Costa Clara', 'Feira de Santana', 'Vitória da Conquista', 'Porto Seguro', 'Ilhéus', 'Camaçari', 'Lauro de Freitas', 'Barreiras'],
  CE: ['Fortaleza', 'Juazeiro do Norte', 'Sobral', 'Caucaia', 'Aquiraz'],
  DF: ['Brasília', 'Taguatinga', 'Águas Claras'],
  ES: ['Vitória', 'Vila Velha', 'Serra', 'Cariacica', 'Guarapari', 'Cachoeiro de Itapemirim'],
  GO: ['Goiânia', 'Aparecida de Goiânia', 'Anápolis', 'Caldas Novas', 'Rio Verde', 'Pirenópolis'],
  MA: ['São Luís', 'Imperatriz', 'Barreirinhas', 'Caxias'],
  MT: ['Cuiabá', 'Várzea Grande', 'Rondonópolis', 'Sinop', 'Chapada dos Guimarães'],
  MS: ['Campo Grande', 'Dourados', 'Três Lagoas', 'Bonito', 'Corumbá'],
  MG: ['Belo Horizonte', 'Ouro Sereno', 'Uberlândia', 'Contagem', 'Juiz de Fora', 'Betim', 'Montes Claros', 'Uberaba', 'Poços de Caldas', 'Ouro Preto', 'Divinópolis', 'Governador Valadares'],
  PA: ['Belém', 'Ananindeua', 'Santarém', 'Marabá', 'Parauapebas'],
  PB: ['João Pessoa', 'Campina Grande', 'Cabedelo', 'Patos'],
  PR: ['Curitiba', 'Londrina', 'Maringá', 'Ponta Grossa', 'Cascavel', 'Foz do Iguaçu', 'São José dos Pinhais'],
  PE: ['Recife', 'Olinda', 'Jaboatão dos Guararapes', 'Caruaru', 'Petrolina', 'Porto de Galinhas', 'Bonito'],
  PI: ['Teresina', 'Parnaíba', 'Picos'],
  RJ: ['Rio de Janeiro', 'Niterói', 'Duque de Caxias', 'Nova Iguaçu', 'Petrópolis', 'Cabo Frio', 'Armação dos Búzios', 'Campos dos Goytacazes', 'Angra dos Reis', 'Volta Redonda'],
  RN: ['Natal', 'Mossoró', 'Parnamirim', 'Tibau do Sul', 'Santa Maria'],
  RS: ['Porto Alegre', 'Caxias do Sul', 'Pelotas', 'Canoas', 'Santa Maria', 'Gramado', 'Novo Hamburgo', 'Passo Fundo'],
  RO: ['Porto Velho', 'Ji-Paraná', 'Ariquemes'],
  RR: ['Boa Vista', 'Rorainópolis'],
  SC: ['Florianópolis', 'Joinville', 'Blumenau', 'Balneário Camboriú', 'Itajaí', 'Chapecó', 'Criciúma', 'São José'],
  SP: ['São Paulo', 'Campinas', 'Santos', 'Guarulhos', 'São Bernardo do Campo', 'Santo André', 'Osasco', 'Ribeirão Preto', 'Sorocaba', 'São José dos Campos', 'Jundiaí', 'Piracicaba', 'Bauru', 'Barretos', 'Campos do Jordão'],
  SE: ['Aracaju', 'Nossa Senhora do Socorro', 'Lagarto'],
  TO: ['Palmas', 'Araguaína', 'Gurupi'],
};

export type SyntheticCepMatch = {
  postalCode: string;
  street: string;
  city: string;
  region: string;
  country: 'Brasil';
};

// Base offline exclusivamente sintética/demonstrativa para ensaio de preenchimento assistido por CEP (sem API externa).
const SYNTHETIC_CEP_TABLE: Readonly<Record<string, SyntheticCepMatch>> = {
  '01310100': { postalCode: '01310-100', street: 'Avenida Paulista', city: 'São Paulo', region: 'SP', country: 'Brasil' },
  '13010111': { postalCode: '13010-111', street: 'Avenida Francisco Glicério', city: 'Campinas', region: 'SP', country: 'Brasil' },
  '20040020': { postalCode: '20040-020', street: 'Avenida Rio Branco', city: 'Rio de Janeiro', region: 'RJ', country: 'Brasil' },
  '30130010': { postalCode: '30130-010', street: 'Praça Sete de Setembro', city: 'Belo Horizonte', region: 'MG', country: 'Brasil' },
  '35400000': { postalCode: '35400-000', street: 'Rua da Praça Central', city: 'Ouro Sereno', region: 'MG', country: 'Brasil' },
  '40020000': { postalCode: '40020-000', street: 'Avenida Sete de Setembro', city: 'Salvador', region: 'BA', country: 'Brasil' },
  '45800000': { postalCode: '45800-000', street: 'Avenida Beira Mar', city: 'Costa Clara', region: 'BA', country: 'Brasil' },
  '80010000': { postalCode: '80010-000', street: 'Rua XV de Novembro', city: 'Curitiba', region: 'PR', country: 'Brasil' },
  '88010000': { postalCode: '88010-000', street: 'Rua Felipe Schmidt', city: 'Florianópolis', region: 'SC', country: 'Brasil' },
  '90010000': { postalCode: '90010-000', street: 'Rua dos Andradas', city: 'Porto Alegre', region: 'RS', country: 'Brasil' },
  '00000100': { postalCode: '00000-100', street: 'Rua do Ensaio', city: 'Ouro Sereno', region: 'MG', country: 'Brasil' },
};

export function normalizeGeoText(raw: string | null | undefined): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isBrazilCountry(country: string | null | undefined): boolean {
  const n = normalizeGeoText(country);
  return !n || n === 'brasil' || n === 'brazil' || n === 'br';
}

export function resolveBrazilUfCode(raw: string | null | undefined): string | null {
  const n = normalizeGeoText(raw);
  if (!n) return null;
  for (const st of BRAZIL_STATES) {
    if (st.code.toLowerCase() === n || normalizeGeoText(st.name) === n) return st.code;
  }
  const prefix = /^([a-z]{2})\s*[-–—·]/.exec(n);
  if (prefix) {
    const found = BRAZIL_STATES.find(st => st.code.toLowerCase() === prefix[1]);
    if (found) return found.code;
  }
  return null;
}

export function formatBrazilCep(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length > 5) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return digits;
}

export function lookupSyntheticCep(raw: string): SyntheticCepMatch | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 8) return null;
  return SYNTHETIC_CEP_TABLE[digits] ?? null;
}

export function getCitiesForBrazilUf(regionRaw: string | null | undefined): readonly string[] {
  const code = resolveBrazilUfCode(regionRaw);
  if (!code) return [];
  return BRAZIL_CITIES_BY_UF[code] ?? [];
}

// V97 R06: identidade geográfica canônica (país + UF/região + cidade) sem fundir homônimos nem dividir acentos.
export function canonicalRegionCode(regionRaw: string | null | undefined, countryRaw?: string | null): string {
  const trimmed = String(regionRaw ?? '').trim();
  if (!trimmed) return '';
  if (isBrazilCountry(countryRaw)) {
    return resolveBrazilUfCode(trimmed) ?? trimmed;
  }
  return trimmed;
}

export function canonicalCityKey(
  cityRaw: string | null | undefined,
  regionRaw?: string | null,
  countryRaw?: string | null,
): string {
  const c = normalizeGeoText(cityRaw);
  if (!c) return '';
  const br = isBrazilCountry(countryRaw);
  const ctry = br ? 'br' : normalizeGeoText(countryRaw);
  const reg = br
    ? (resolveBrazilUfCode(regionRaw) ?? normalizeGeoText(regionRaw)).toLowerCase()
    : normalizeGeoText(regionRaw);
  return `${ctry}|${reg}|${c}`;
}

export function formatCityLabel(
  cityRaw: string | null | undefined,
  regionRaw?: string | null,
  countryRaw?: string | null,
): string {
  const city = String(cityRaw ?? '').trim();
  if (!city) return 'Sem cidade';
  const br = isBrazilCountry(countryRaw);
  const reg = canonicalRegionCode(regionRaw, countryRaw);
  if (br) {
    return reg ? `${city}/${reg}` : city;
  }
  const ctry = String(countryRaw ?? '').trim();
  return [city, reg, ctry].filter(Boolean).join(', ');
}

export function matchesRegionFilter(
  itemRegion: string | null | undefined,
  filterRaw: string | null | undefined,
  itemCountry?: string | null,
): boolean {
  const f = String(filterRaw ?? '').trim();
  if (!f) return true;
  if (isBrazilCountry(itemCountry)) {
    const itemUf = resolveBrazilUfCode(itemRegion) ?? normalizeGeoText(itemRegion);
    const filterUf = resolveBrazilUfCode(f) ?? normalizeGeoText(f);
    return itemUf.toLowerCase() === filterUf.toLowerCase();
  }
  return normalizeGeoText(itemRegion) === normalizeGeoText(f);
}

export function matchesCityFilter(
  item: { city?: string | null; region?: string | null; country?: string | null },
  filterRaw: string | null | undefined,
): boolean {
  const f = String(filterRaw ?? '').trim();
  if (!f) return true;
  if (f.includes('|')) {
    return canonicalCityKey(item.city, item.region, item.country) === f.toLowerCase();
  }
  // Rótulo brasileiro "Cidade/UF"
  const brMatch = /^(.+?)\s*\/\s*([A-Za-z]{2})$/.exec(f);
  if (brMatch) {
    const [, fCity, fUf] = brMatch;
    return (
      isBrazilCountry(item.country) &&
      normalizeGeoText(item.city) === normalizeGeoText(fCity) &&
      matchesRegionFilter(item.region, fUf, item.country)
    );
  }
  // Rótulo internacional "Cidade, Região, País" ou "Cidade, País"
  if (f.includes(',')) {
    return normalizeGeoText(formatCityLabel(item.city, item.region, item.country)) === normalizeGeoText(f);
  }
  // Retrocompatibilidade para filtro simples por nome da cidade (sem acento/caixa)
  return normalizeGeoText(item.city) === normalizeGeoText(f);
}
