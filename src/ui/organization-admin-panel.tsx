'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AddressFields, EMPTY_ADDRESS, type AddressValue } from './address-fields';
import { sendCommand } from './format';

export type OrganizationItem = {
  id: string;
  name: string;
  systemKey?: string | null;
  legalName: string | null;
  tradeName: string | null;
  documentType: string | null;
  documentNumber: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  postalCode: string | null;
  street: string | null;
  addressNumber: string | null;
  complement: string | null;
  issuerRevision: number;
  _count: { teams: number };
};

export function OrganizationAdminPanel({
  organizations,
}: {
  organizations: OrganizationItem[];
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [documentType, setDocumentType] = useState('CNPJ');
  const [documentNumber, setDocumentNumber] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState<AddressValue>({ ...EMPTY_ADDRESS });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  function startCreate() {
    setEditingId(null);
    setCreating(true);
    setName('');
    setLegalName('');
    setTradeName('');
    setDocumentType('CNPJ');
    setDocumentNumber('');
    setEmail('');
    setPhone('');
    setAddress({ ...EMPTY_ADDRESS });
    setFeedback(null);
  }

  function startEdit(org: OrganizationItem) {
    setCreating(false);
    setEditingId(org.id);
    setName(org.name);
    setLegalName(org.legalName ?? '');
    setTradeName(org.tradeName ?? '');
    setDocumentType(org.documentType ?? 'CNPJ');
    setDocumentNumber(org.documentNumber ?? '');
    setEmail(org.email ?? '');
    setPhone(org.phone ?? '');
    setAddress({
      country: org.country ?? 'Brasil',
      region: org.region ?? '',
      city: org.city ?? '',
      postalCode: org.postalCode ?? '',
      street: org.street ?? '',
      addressNumber: org.addressNumber ?? '',
      complement: org.complement ?? '',
    });
    setRevision(org.issuerRevision);
    setFeedback(null);
  }

  async function submitForm(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    const payload = {
      context: null,
      name: name.trim(),
      legalName: legalName.trim() || null,
      tradeName: tradeName.trim() || null,
      documentType: documentType.trim() || null,
      documentNumber: documentNumber.trim() || null,
      email: email.trim() || null,
      phone: phone.trim() || null,
      country: address.country.trim() || null,
      region: address.region.trim() || null,
      city: address.city.trim() || null,
      postalCode: address.postalCode.trim() || null,
      street: address.street.trim() || null,
      addressNumber: address.addressNumber.trim() || null,
      complement: address.complement.trim() || null,
    };
    const res = editingId
      ? await sendCommand('organization.update', { ...payload, id: editingId, issuerRevision: revision })
      : await sendCommand('organization.create', payload);
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.message });
      return;
    }
    setCreating(false);
    setEditingId(null);
    setFeedback({
      kind: 'ok',
      text: editingId
        ? 'Identidade institucional da organização atualizada (vale para novas minutas contratuais).'
        : 'Organização criada. Agora você pode criar equipes vinculadas a ela.',
    });
    router.refresh();
  }

  return (
    <section className="panel inset stack" aria-label="Organizações e identidade emitente">
      <div className="section-head">
        <div>
          <h2>Organizações e identidade emitente</h2>
          <p className="muted">
            Cadastre novas organizações participantes e mantenha os dados emitentes usados em novas minutas contratuais.
          </p>
        </div>
        {!creating && !editingId && (
          <button type="button" className="button small primary" onClick={startCreate}>
            + Nova organização
          </button>
        )}
      </div>

      {feedback && (
        <p className={`notice ${feedback.kind === 'ok' ? 'success' : 'error'}`} role="status">
          {feedback.text}
        </p>
      )}

      {(creating || editingId) && (
        <form className="sub-card stack" onSubmit={submitForm}>
          <h3>{editingId ? 'Editar organização e identidade emitente' : 'Nova organização participante'}</h3>
          <div className="fields grid">
            <label>
              Nome de exibição *
              <input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={160} required />
            </label>
            <label>
              Razão social (emitente)
              <input type="text" value={legalName} onChange={e => setLegalName(e.target.value)} maxLength={180} placeholder="Ex.: Nine Shows Produção Artística Ltda." />
            </label>
            <label>
              Nome fantasia
              <input type="text" value={tradeName} onChange={e => setTradeName(e.target.value)} maxLength={180} placeholder="Ex.: Nine Shows" />
            </label>
            <label>
              Tipo de documento
              <input type="text" value={documentType} onChange={e => setDocumentType(e.target.value)} maxLength={40} placeholder="CNPJ" />
            </label>
            <label>
              Número do documento (sintético)
              <input type="text" value={documentNumber} onChange={e => setDocumentNumber(e.target.value)} maxLength={80} placeholder="00.000.000/0001-00" />
            </label>
            <label>
              E-mail institucional
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={254} placeholder="contato@organizacao.example" />
            </label>
            <label>
              Telefone institucional
              <input type="text" value={phone} onChange={e => setPhone(e.target.value)} maxLength={60} placeholder="+55 00 9000-0000" />
            </label>
          </div>
          <AddressFields value={address} onChange={setAddress} />
          <div className="actions">
            <button type="submit" className="button primary small" disabled={busy}>
              {busy ? 'Salvando…' : editingId ? 'Salvar identidade' : 'Criar organização'}
            </button>
            <button type="button" className="button small quiet" onClick={() => { setCreating(false); setEditingId(null); }}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="stack">
        {organizations.map(org => (
          <div key={org.id} className="sub-card setting-row">
            <div>
              <div className="actions" style={{ gap: 8 }}>
                <strong>{org.name}</strong>
                {org.systemKey === 'NINE' && <span className="pill confirmed">Organização principal</span>}
              </div>
              <small className="muted">
                {[
                  org.legalName || org.tradeName,
                  org.documentNumber ? `${org.documentType ?? 'Doc'}: ${org.documentNumber}` : null,
                  org.city ? `${org.city}${org.region ? '/' + org.region : ''}` : null,
                  `${org._count.teams} ${org._count.teams === 1 ? 'equipe' : 'equipes'}`,
                ].filter(Boolean).join(' · ')}
              </small>
            </div>
            <button type="button" className="button small quiet" onClick={() => startEdit(org)}>
              Identidade emitente
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
