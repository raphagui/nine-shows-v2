import { z } from 'zod';
import { roles } from './policy';

export const id = z.uuid();
const title = z.string().trim().min(1).max(160);
const optionalText = (max: number) => z.string().trim().max(max).transform(v => v || null).optional();
const nullableText = (max: number) => z.string().trim().max(max).transform(v => v || null).nullable().optional();
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const address = {
  country: optionalText(80), region: optionalText(100), city: optionalText(120),
  postalCode: optionalText(30), street: optionalText(180),
  addressNumber: optionalText(30), complement: optionalText(100),
};
const client = z.strictObject({
  name: title, email: z.union([email, z.literal('')]).transform(v => v || null).optional(),
  phone: optionalText(60), documentType: optionalText(60), documentNumber: optionalText(80),
  documentCountry: optionalText(80), ...address,
});
const venue = z.strictObject({
  name: title, ...address, contactName: optionalText(160), contactPhone: optionalText(60),
});

export const pricingComposition = z.enum(['GLOBAL', 'FEE', 'BREAKDOWN', 'CLIENT_LOGISTICS']);
export const dealPriceMode = z.enum(['PACKAGE', 'INDIVIDUAL']);
export const commercialOrigin = z.enum(['NINE', 'EXTERNAL_TEAM']);

const moneyText = nullableText(30);
const percentText = nullableText(20);
const dateText = nullableText(16);
const timeText = nullableText(10);
const requestKey = z.string().trim().min(4).max(80);

const installmentRow = z.strictObject({
  source: z.enum(['amount', 'percent', 'saved']).default('amount'),
  amount: moneyText,
  percent: percentText,
  dueDate: dateText,
});

const specialConditions = z.strictObject({
  riderTitle: nullableText(160),
  riderText: nullableText(4000),
  riderCustomized: z.boolean().optional(),
  exclusivityActive: z.boolean().optional(),
  exclusivityScope: nullableText(160),
  exclusivityStart: dateText,
  exclusivityEnd: dateText,
  exclusivityNote: nullableText(1000),
  soundcheckActive: z.boolean().optional(),
  soundcheckDate: dateText,
  soundcheckTime: timeText,
  soundcheckNote: nullableText(1000),
  rehearsalActive: z.boolean().optional(),
  rehearsalDate: dateText,
  rehearsalTime: timeText,
  rehearsalNote: nullableText(1000),
});

const showQuoteInput = z.strictObject({
  pricingComposition,
  price: moneyText,
  fee: moneyText,
  logistics: moneyText,
});

const showCreateInput = z.strictObject({
  artistId: id,
  title,
  venueId: id.nullable().optional(),
  city: nullableText(120),
  region: nullableText(100),
  country: nullableText(80),
  commercialDate: dateText,
  clockTime: timeText,
  overnight: z.boolean().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  pricingComposition: pricingComposition.optional(),
  price: moneyText,
  fee: moneyText,
  logistics: moneyText,
  conditions: specialConditions.optional(),
});

export const login = z.strictObject({ email, password: z.string().min(1).max(256) });
const context = { context: id.nullable() };
const target = { id, revision: z.number().int().nonnegative() };
const action = <T extends string>(key: T) => ({ action: z.literal(key) });

export const command = z.discriminatedUnion('action', [
  z.strictObject({ ...action('context'), teamId: id.nullable() }),
  z.strictObject({ ...action('person.create'), ...context, name: title, reference: optionalText(160) }),
  z.strictObject({ ...action('person.update'), ...context, id, name: title, reference: optionalText(160) }),
  z.strictObject({ ...action('team.create'), ...context, organizationId: id, name: title }),
  z.strictObject({ ...action('team.update'), ...context, id, name: title }),
  z.strictObject({ ...action('artist.create'), ...context, teamId: id, name: title, personId: id.nullable() }),
  z.strictObject({ ...action('artist.update'), ...context, id, name: title }),
  z.strictObject({ ...action('artist.link'), ...context, teamId: id, artistId: id }),
  z.strictObject({
    ...action('artist.commercial.update'), ...context, id,
    minimumFee: moneyText,
    defaultRiderTitle: nullableText(160),
    defaultRiderText: nullableText(4000),
  }),
  z.strictObject({
    ...action('membership.set'), ...context, personId: id, teamId: id, role: z.enum(roles),
    active: z.boolean(), artistIds: z.array(id).max(50), expectedRevision: z.number().int().nonnegative().nullable(), reason: optionalText(240),
  }),
  z.strictObject({ ...action('account.active'), ...context, ...target, active: z.boolean(), reason: optionalText(240) }),
  z.strictObject({ ...action('client.create'), ...context, teamId: id, data: client }),
  z.strictObject({ ...action('client.update'), ...context, ...target, data: client }),
  z.strictObject({ ...action('wallet.set'), ...context, clientId: id, personId: id, active: z.boolean(), expectedRevision: z.number().int().nonnegative().nullable(), reason: optionalText(240) }),
  z.strictObject({ ...action('venue.create'), ...context, teamId: id, data: venue }),
  z.strictObject({ ...action('venue.update'), ...context, ...target, data: venue }),

  // E7.1 · Comercial, Novo Show e Agenda
  z.strictObject({
    ...action('deal.create'), ...context,
    requestId: requestKey.optional(),
    teamId: id,
    ownerPersonId: id.optional(),
    commercialOrigin: commercialOrigin.optional(),
    clientId: id,
    priceMode: dealPriceMode.default('PACKAGE'),
    packageComposition: pricingComposition.default('GLOBAL'),
    packageTotal: moneyText,
    packageFee: moneyText,
    packageLogistics: moneyText,
    terms: nullableText(4000),
    installments: z.array(installmentRow).max(36).default([]),
    shows: z.array(showCreateInput).min(1).max(20),
  }),
  z.strictObject({
    ...action('deal.pricing.update'), ...context, ...target,
    priceMode: dealPriceMode,
    packageComposition: pricingComposition.default('GLOBAL'),
    packageTotal: moneyText,
    packageFee: moneyText,
    packageLogistics: moneyText,
    terms: nullableText(4000),
    showQuotes: z.record(id, showQuoteInput).optional(),
    installments: z.array(installmentRow).max(36).optional(),
  }),
  z.strictObject({
    ...action('deal.partial.update'), ...context, ...target,
    showId: id.nullable().optional(),
    fee: moneyText,
    logistics: moneyText,
  }),
  z.strictObject({
    ...action('deal.pacts.update'), ...context, ...target,
    values: z.record(id, moneyText),
  }),
  z.strictObject({
    ...action('deal.installments.update'), ...context, ...target,
    installments: z.array(installmentRow).max(36),
    jointPackageTotal: moneyText,
    jointShowFee: moneyText,
    jointShowPrice: moneyText,
  }),
  z.strictObject({
    ...action('deal.client.replace'), ...context, ...target,
    clientId: id,
  }),
  z.strictObject({
    ...action('show.include'), ...context,
    dealId: id,
    dealRevision: z.number().int().nonnegative(),
    show: showCreateInput,
  }),
  z.strictObject({
    ...action('show.identity.update'), ...context, ...target,
    title,
  }),
  z.strictObject({
    ...action('show.schedule.update'), ...context, ...target,
    commercialDate: dateText,
    clockTime: timeText,
    overnight: z.boolean().default(false),
    durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  }),
  z.strictObject({
    ...action('show.location.update'), ...context, ...target,
    venueId: id.nullable().optional(),
    city: nullableText(120),
    region: nullableText(100),
    country: nullableText(80),
  }),
  z.strictObject({
    ...action('show.conditions.update'), ...context, ...target,
    conditions: specialConditions,
  }),
  z.strictObject({
    ...action('show.phase.set'), ...context, ...target,
    phase: z.enum(['ACTIVE', 'POSTPONED', 'CANCELED']),
    note: nullableText(400),
    commercialDate: dateText,
    clockTime: timeText,
    overnight: z.boolean().optional(),
    durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
    retainPriorDate: z.boolean().optional(),
  }),
  z.strictObject({
    ...action('evidence.signal.record'), ...context,
    dealId: id,
    dealRevision: z.number().int().nonnegative(),
    requestId: requestKey,
    showIds: z.array(id).min(1).max(20),
    amount: z.string().trim().min(1).max(30),
    paidAt: z.string().trim().min(8).max(16),
    documentId: id.nullable().optional(),
    note: nullableText(500),
    historical: z.boolean().optional(),
  }),
  z.strictObject({
    ...action('evidence.signal.extend'), ...context,
    dealId: id,
    dealRevision: z.number().int().nonnegative(),
    evidenceId: id,
    requestId: requestKey,
    showIds: z.array(id).min(1).max(20),
  }),
  z.strictObject({
    ...action('evidence.contract.record'), ...context,
    dealId: id,
    dealRevision: z.number().int().nonnegative(),
    requestId: requestKey,
    showIds: z.array(id).min(1).max(20),
    documentId: id,
    signedDeclared: z.literal(true),
    note: nullableText(500),
    historical: z.boolean().optional(),
  }),
  z.strictObject({
    ...action('unavailability.create'), ...context,
    artistId: id,
    date: z.string().trim().min(8).max(16),
    reason: z.string().trim().min(1).max(240),
  }),
  z.strictObject({
    ...action('unavailability.remove'), ...context, ...target,
    reason: nullableText(240),
  }),
  z.strictObject({
    ...action('negotiations.expire'), ...context,
    asOfDate: dateText,
  }),
]);

export type Command = z.infer<typeof command>;
