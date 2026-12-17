import { z } from 'zod';
import { roles } from './policy';

export const id = z.uuid();
const title = z.string().trim().min(1).max(160);
const optionalText = (max: number) => z.string().trim().max(max).transform(v => v || null).optional();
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
    ...action('membership.set'), ...context, personId: id, teamId: id, role: z.enum(roles),
    active: z.boolean(), artistIds: z.array(id).max(50), expectedRevision: z.number().int().nonnegative().nullable(), reason: optionalText(240),
  }),
  z.strictObject({ ...action('account.active'), ...context, ...target, active: z.boolean(), reason: optionalText(240) }),
  z.strictObject({ ...action('client.create'), ...context, teamId: id, data: client }),
  z.strictObject({ ...action('client.update'), ...context, ...target, data: client }),
  z.strictObject({ ...action('wallet.set'), ...context, clientId: id, personId: id, active: z.boolean(), expectedRevision: z.number().int().nonnegative().nullable(), reason: optionalText(240) }),
  z.strictObject({ ...action('venue.create'), ...context, teamId: id, data: venue }),
  z.strictObject({ ...action('venue.update'), ...context, ...target, data: venue }),
]);

export type Command = z.infer<typeof command>;
