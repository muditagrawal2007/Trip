import { useEffect, useState } from 'react';
import { api, getUser, setAuth, clearAuth } from './api';

function Avatar({ name }) {
  const initials = (name || '?').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return <div className="member-avatar">{initials || '?'}</div>;
}

function Money({ n }) {
  return <span className="amount">₹{Number(n || 0).toLocaleString('en-IN')}</span>;
}

function formatMoney(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}

function Modal({ open, onClose, title, children, actions }) {
  if (!open) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-title">{title}</div>
        {children}
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}

function Auth({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [mobile, setMobile] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const fn = mode === 'login' ? api.login : api.signup;
      const payload = mode === 'login' ? { mobile, password } : { mobile, name, password };
      const res = await fn(payload);
      setAuth(res.token, res.user);
      onAuth(res.user);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="logo" style={{ fontSize: 28, marginBottom: 4 }}>
          <span className="logo-dot" />TRIP
        </div>
        <div className="tagline" style={{ marginBottom: 20 }}>
          {mode === 'login' ? 'Sign in to your account' : 'Create your account'}
        </div>

        {err && <div className="shout shout-error">{err}</div>}

        <form onSubmit={submit}>
          <div className="field">
            <label className="label">Mobile Number</label>
            <input
              className="input"
              value={mobile}
              onChange={e => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="10-digit mobile"
              inputMode="numeric"
              autoComplete="tel"
              autoFocus
            />
          </div>
          {mode === 'signup' && (
            <div className="field">
              <label className="label">Your Name</label>
              <input
                className="input"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="What should we call you?"
              />
            </div>
          )}
          <div className="field">
            <label className="label">Password</label>
            <input
              className="input"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'At least 4 characters' : 'Your password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </div>
          <button className="btn" style={{ width: '100%' }} disabled={busy}>
            {busy ? 'Please wait…' : (mode === 'login' ? 'Sign In' : 'Create Account')}
          </button>
        </form>

        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <button
            type="button"
            className="btn-ghost"
            onClick={() => { setErr(''); setMode(mode === 'login' ? 'signup' : 'login'); }}
            style={{ display: 'inline', padding: 0, color: 'var(--fg)', fontWeight: 500 }}
          >
            {mode === 'login' ? 'Sign up' : 'Sign in'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Home({ user, onOpen, onCreate, onLogout }) {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = () => {
    setLoading(true);
    api.listTrips().then(setTrips).catch(e => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  return (
    <div>
      <div className="row" style={{ marginBottom: 18, alignItems: 'center' }}>
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 600 }}>Your Trips</h2>
          <div className="trip-meta">Signed in as <strong>{user.name}</strong> · {user.mobile}</div>
        </div>
        <div style={{ flex: 'none', display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={load}>Refresh</button>
          <button className="btn" onClick={onCreate}>+ New Trip</button>
          <button className="btn btn-secondary" onClick={onLogout}>Sign out</button>
        </div>
      </div>

      {err && <div className="shout shout-error">{err}</div>}
      {loading && <div className="empty">Loading trips…</div>}
      {!loading && trips.length === 0 && (
        <div className="empty">
          No trips yet. Create your first trip to start tracking payments.
        </div>
      )}

      <div className="trip-list">
        {trips.map(t => (
          <div key={t.id} className="trip-item" onClick={() => onOpen(t.id)}>
            <div>
              <div className="trip-name">{t.name}</div>
              <div className="trip-meta">Trip group</div>
            </div>
            <div className="row" style={{ flex: 'none' }}>→</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CreateTrip({ onClose, onCreate }) {
  const [name, setName] = useState('');
  const [memberInput, setMemberInput] = useState({ name: '', mobile: '' });
  const [members, setMembers] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const addMember = () => {
    const n = memberInput.name.trim();
    const m = memberInput.mobile.replace(/\D/g, '').slice(-10);
    if (!n || m.length !== 10) return;
    if (members.some(x => x.mobile === m)) {
      setMemberInput({ name: '', mobile: '' });
      return;
    }
    setMembers([...members, { name: n, mobile: m }]);
    setMemberInput({ name: '', mobile: '' });
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!name.trim()) { setErr('Trip name required'); return; }
    setBusy(true);
    try {
      const trip = await api.createTrip({ name: name.trim(), members });
      onCreate(trip);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Create a Trip"
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button form="trip-form" className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create Trip'}</button>
        </>
      }
    >
      <form id="trip-form" onSubmit={submit}>
        {err && <div className="shout shout-error">{err}</div>}
        <div className="shout shout-info">
          You will be the <strong>leader</strong>. Any member can log a group expense (split equally) or a personal expense (their own only).
        </div>
        <div className="field">
          <label className="label">Trip Name</label>
          <input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Goa weekend" autoFocus />
        </div>
        <div className="field">
          <label className="label">Add Members</label>
          <div className="row" style={{ gap: 8 }}>
            <input
              className="input"
              value={memberInput.name}
              onChange={e => setMemberInput({ ...memberInput, name: e.target.value })}
              placeholder="Name"
              style={{ flex: 1 }}
            />
            <input
              className="input"
              value={memberInput.mobile}
              onChange={e => setMemberInput({ ...memberInput, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addMember(); } }}
              placeholder="Mobile"
              inputMode="numeric"
              style={{ flex: 1 }}
            />
            <button type="button" className="btn btn-secondary" onClick={addMember} style={{ flex: 'none' }}>Add</button>
          </div>
          <div className="trip-meta" style={{ marginTop: 6, fontSize: 12 }}>
            New members get an account with their mobile as the default password.
          </div>
        </div>
        {members.length > 0 && (
          <div className="field">
            <div className="label">Members ({members.length})</div>
            <div className="member-list">
              {members.map(m => (
                <div key={m.mobile} className="member-row">
                  <div className="member-info">
                    <Avatar name={m.name} />
                    <div>
                      <div>{m.name}</div>
                      <div className="member-payments">{m.mobile}</div>
                    </div>
                  </div>
                  <button type="button" className="btn-ghost" onClick={() => setMembers(members.filter(x => x.mobile !== m.mobile))}>Remove</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}

function TripDetail({ tripId, user, onBack }) {
  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [paymentType, setPaymentType] = useState(null); // 'group' | 'self' | null
  const [settleTarget, setSettleTarget] = useState(null);

  const load = () => {
    setLoading(true);
    api.getTrip(tripId).then(setTrip).catch(e => setErr(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [tripId]);

  const isLeader = trip && trip.leader_user_id === user.id;

  const handleVerify = async (payment, action) => {
    if (!isLeader) return;
    const verification_comment = window.prompt(action === 'verify' ? 'Verification note (optional):' : 'Rejection reason:', '') || '';
    try {
      await api.verifyPayment(payment.id, { action, verification_comment });
      load();
    } catch (e) {
      alert(e.message);
    }
  };

  if (loading) return <div className="empty">Loading trip…</div>;
  if (!trip) return <div className="shout shout-error">{err || 'Trip not found'}</div>;

  const verifiedPayments = (trip.payments || []).filter(p => p.status === 'verified');
  const groupPayments = verifiedPayments.filter(p => (p.payment_type || 'group') === 'group');
  const selfPayments = verifiedPayments.filter(p => p.payment_type === 'self');
  const totalGroupPaid = groupPayments.reduce((s, p) => s + Number(p.amount), 0);
  const totalSelfPaid = selfPayments.reduce((s, p) => s + Number(p.amount), 0);
  const totalPending = (trip.payments || []).filter(p => p.status === 'pending').reduce((s, p) => s + Number(p.amount), 0);
  const perPerson = trip.per_person_share ?? (totalGroupPaid / (trip.members.length || 1));
  const balances = trip.balances || {};
  const myBalance = balances[user.id];

  return (
    <div>
      <button className="back-link" onClick={onBack}>← All trips</button>

      <div className="row" style={{ marginBottom: 12, alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 600 }}>{trip.name}</h1>
          <div className="trip-meta">
            Leader: <strong>{trip.leader_name}</strong> ({trip.leader_mobile})
            {isLeader && <span className="leader-badge">YOU ARE LEADER</span>}
          </div>
        </div>
        <button className="btn btn-secondary" onClick={load} style={{ flex: 'none' }}>Refresh</button>
      </div>

      {err && <div className="shout shout-error">{err}</div>}

      <div className="summary">
        <div className="summary-item">
          <div className="summary-label">Group Total</div>
          <div className="summary-value"><Money n={totalGroupPaid} /></div>
        </div>
        <div className="summary-item">
          <div className="summary-label">Per Person</div>
          <div className="summary-value"><Money n={perPerson} /></div>
        </div>
        <div className="summary-item">
          <div className="summary-label">Personal Spend</div>
          <div className="summary-value" style={{ fontSize: 16 }}><Money n={totalSelfPaid} /></div>
        </div>
        <div className="summary-item">
          <div className="summary-label">Pending</div>
          <div className="summary-value" style={{ color: 'var(--amber)' }}><Money n={totalPending} /></div>
        </div>
      </div>

      {myBalance && (
        <div className="my-balance" style={{
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 14,
          marginBottom: 16,
          background: myBalance.net < -0.5 ? '#fef2f2' : myBalance.net > 0.5 ? '#ecfdf5' : '#f9fafb',
        }}>
          <div className="summary-label" style={{ marginBottom: 6 }}>Your Balance</div>
          {myBalance.net < -0.5 && (
            <div>
              You are due to pay <strong><Money n={Math.abs(myBalance.net)} /></strong>.
              <div className="trip-meta" style={{ fontSize: 12, marginTop: 4 }}>
                Click a member below who is due — pay them directly.
              </div>
            </div>
          )}
          {myBalance.net > 0.5 && (
            <div>
              You are due to receive <strong style={{ color: 'var(--green)' }}><Money n={myBalance.net} /></strong>.
              <div className="trip-meta" style={{ fontSize: 12, marginTop: 4 }}>
                Members who owe can click your name to pay. Confirm "Received" after they pay.
              </div>
            </div>
          )}
          {Math.abs(myBalance.net) <= 0.5 && <div>You are settled up. ✓</div>}
        </div>
      )}

      {/* Per-pair breakdown — who owes whom specifically */}
      {(trip.settlement_suggestions || []).length > 0 && (
        <div className="settlement-suggestions" style={{
          border: '1px solid var(--border)', borderRadius: 10, padding: 14,
          marginBottom: 16, background: '#f9fafb',
        }}>
          <div className="summary-label" style={{ marginBottom: 10 }}>Breakdown — who owes whom</div>
          {(trip.settlement_suggestions || []).map((s, i) => {
            const isMyAction = s.from_user_id === user.id;
            return (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
                padding: '8px 10px', background: '#fff', border: '1px solid var(--border)',
                borderRadius: 8, marginBottom: 6,
              }}>
                <span style={{ fontWeight: 600 }}>{s.from_name}</span>
                <span style={{ color: 'var(--muted)' }}>is due to pay</span>
                <strong style={{ color: 'var(--green)' }}><Money n={s.amount} /></strong>
                <span style={{ color: 'var(--muted)' }}>to</span>
                <span style={{ fontWeight: 600 }}>{s.to_name}</span>
                {isMyAction && (
                  <button
                    className="btn btn-sm"
                    style={{ marginLeft: 'auto', flex: 'none' }}
                    onClick={() => setSettleTarget(trip.members.find(x => x.user_id === s.to_user_id))}
                  >Pay {s.to_name}</button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="section-header">
        <h2>Members</h2>
      </div>
      <div className="member-list">
        {trip.members.map(m => {
          const b = balances[m.user_id] || { net: 0, contributed: 0, self_total: 0, settled_in: 0, settled_out: 0, per_person_share: perPerson };
          const isYou = m.user_id === user.id;
          const canBePaid = !isYou && b.net > 0.5 && myBalance && myBalance.net < -0.5;
          return (
            <div
              key={m.id}
              className="member-row"
              style={canBePaid ? { cursor: 'pointer', borderColor: 'var(--fg)' } : null}
              onClick={canBePaid ? () => setSettleTarget(m) : undefined}
            >
              <div className="member-info">
                <Avatar name={m.name} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div>
                    {m.name}
                    {m.is_leader ? <span className="leader-badge">LEADER</span> : null}
                    {isYou && <span className="leader-badge" style={{ background: '#dbeafe', color: '#1e3a8a' }}>YOU</span>}
                  </div>
                  <div className="member-payments">{m.mobile}</div>
                  {b.self_total > 0 && (
                    <div className="member-payments" style={{ fontSize: 11, marginTop: 2 }}>
                      Personal: <Money n={b.self_total} />
                    </div>
                  )}
                </div>
              </div>
              <div style={{ textAlign: 'right', flex: 'none', minWidth: 140 }}>
                <div style={{
                  fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums',
                  color: b.net < -0.5 ? 'var(--red)' : b.net > 0.5 ? 'var(--green)' : 'var(--muted)',
                }}>
                  {b.net < -0.5 && `due to pay ${formatMoney(Math.abs(b.net))}`}
                  {b.net > 0.5 && `due to receive ${formatMoney(b.net)}`}
                  {Math.abs(b.net) <= 0.5 && 'settled'}
                </div>
                {canBePaid && (
                  <div style={{ fontSize: 11, color: 'var(--fg)', marginTop: 4, fontWeight: 500 }}>
                    Click to pay →
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Settlements */}
      <div className="section-header"><h2>Settlements</h2></div>
      {(trip.settlements || []).length === 0 ? (
        <div className="empty">No peer-to-peer payments yet. Click on a member who is due to receive money to pay them.</div>
      ) : (
        <div className="payment-list">
          {(trip.settlements || []).map(s => (
            <div key={s.id} className="payment-row">
              <div>
                <div className="payment-meta">
                  <Avatar name={s.from_name} />
                  <strong>{s.from_name}</strong>
                  {s.from_user_id === user.id && <span className="leader-badge" style={{ background: '#dbeafe', color: '#1e3a8a' }}>YOU</span>}
                  <span style={{ color: 'var(--muted)' }}>paid</span>
                  <strong>{s.to_name}</strong>
                  {s.to_user_id === user.id && <span className="leader-badge" style={{ background: '#fef3c7', color: '#92400e' }}>DUE TO YOU</span>}
                  <span className={`status status-${s.status}`}>{s.status}</span>
                </div>
                <div className="payment-amount"><Money n={s.amount} /></div>
                {s.comment && <div className="payment-comment"><strong>Note:</strong> {s.comment}</div>}
                {s.verified_at && (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>
                    {s.status === 'verified' ? 'Confirmed received' : 'Disputed'} by {s.verified_by_name} on {new Date(s.verified_at + 'Z').toLocaleString()}
                  </div>
                )}
              </div>
              <div className="payment-actions">
                {/* The RECEIVER confirms or disputes */}
                {s.to_user_id === user.id && s.status === 'pending' && (
                  <>
                    <button
                      className="btn btn-success btn-sm"
                      onClick={async () => {
                        const note = window.prompt('Optional confirmation note:', '') || '';
                        try { await api.confirmSettlement(s.id, { verification_comment: note }); load(); }
                        catch (e) { alert(e.message); }
                      }}
                    >Confirm Received</button>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        const note = window.prompt('Reason for dispute:', '');
                        if (!note) return;
                        try { await api.disputeSettlement(s.id, { verification_comment: note }); load(); }
                        catch (e) { alert(e.message); }
                      }}
                    >Dispute</button>
                  </>
                )}
                {s.to_user_id === user.id && s.status !== 'pending' && (
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Locked</span>
                )}
                {s.to_user_id !== user.id && s.status === 'pending' && (
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Awaiting {s.to_name}</span>
                )}
                {(s.from_user_id === user.id || s.to_user_id === user.id) && (
                  <button
                    className="btn-ghost"
                    onClick={async () => {
                      if (!confirm('Delete this settlement?')) return;
                      await api.deleteSettlement(s.id);
                      load();
                    }}
                  >Delete</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Payments */}
      <div className="section-header">
        <h2>Payments</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={() => setPaymentType('group')}>+ Group Payment</button>
          <button className="btn btn-secondary" onClick={() => setPaymentType('self')}>+ Self Payment</button>
        </div>
      </div>

      <div className="payment-list">
        {(trip.payments || []).length === 0 && (
          <div className="empty">No payments yet. Click "+ Group Payment" for shared expenses, or "+ Self Payment" for personal ones.</div>
        )}
        {(trip.payments || []).map(p => {
          const ptype = p.payment_type || 'group';
          return (
            <div key={p.id} className="payment-row">
              <div>
                <div className="payment-meta">
                  <Avatar name={p.member_name} />
                  <strong>{p.member_name}</strong>
                  {p.member_user_id === user.id && <span className="leader-badge" style={{ background: '#dbeafe', color: '#1e3a8a' }}>YOU</span>}
                  <span className={`payment-type type-${ptype}`}>
                    {ptype === 'group' ? 'GROUP' : 'SELF'}
                  </span>
                  <span className={`status status-${p.status}`}>{p.status}</span>
                </div>
                <div className="payment-amount"><Money n={p.amount} /></div>
                {p.place && <div className="payment-place">📍 {p.place}</div>}
                {p.comment && <div className="payment-comment"><strong>Note:</strong> {p.comment}</div>}
                {p.verification_comment && (
                  <div className="payment-comment" style={{ background: '#fef3c7' }}>
                    <strong>Leader:</strong> {p.verification_comment}
                  </div>
                )}
                {p.verified_at && (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>
                    {p.status === 'verified' ? 'Verified' : 'Reviewed'} by {p.verified_by_name} on {new Date(p.verified_at + 'Z').toLocaleString()}
                  </div>
                )}
              </div>
              <div className="payment-actions">
                {isLeader && p.status === 'pending' && (
                  <>
                    <button className="btn btn-success btn-sm" onClick={() => handleVerify(p, 'verify')}>Verify</button>
                    <button className="btn btn-danger btn-sm" onClick={() => handleVerify(p, 'reject')}>Reject</button>
                  </>
                )}
                {isLeader && p.status !== 'pending' && (
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Locked</span>
                )}
                {!isLeader && p.status === 'pending' && (
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Awaiting leader</span>
                )}
                {(p.member_user_id === user.id || isLeader) && (
                  <button
                    className="btn-ghost"
                    onClick={async () => {
                      if (!confirm('Delete this payment?')) return;
                      await api.deletePayment(p.id);
                      load();
                    }}
                  >Delete</button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {paymentType && (
        <AddPayment
          trip={trip}
          paymentType={paymentType}
          onClose={() => setPaymentType(null)}
          onCreated={() => { setPaymentType(null); load(); }}
        />
      )}
      {settleTarget && (
        <AddSettlement
          trip={trip}
          target={settleTarget}
          myBalance={myBalance}
          onClose={() => setSettleTarget(null)}
          onCreated={() => { setSettleTarget(null); load(); }}
        />
      )}
    </div>
  );
}

function AddPayment({ trip, paymentType, onClose, onCreated }) {
  const isGroup = paymentType === 'group';
  const [amount, setAmount] = useState('');
  const [place, setPlace] = useState('');
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    const amt = Number(amount);
    if (!amt || amt <= 0) { setErr('Enter a valid amount'); return; }
    setBusy(true);
    try {
      await api.addPayment(trip.id, {
        amount: amt,
        payment_type: paymentType,
        place: place.trim() || null,
        comment: comment.trim() || null,
      });
      onCreated();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isGroup ? 'Add Group Payment' : 'Add Self Payment'}
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button form="pay-form" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Submit'}</button>
        </>
      }
    >
      <form id="pay-form" onSubmit={submit}>
        {err && <div className="shout shout-error">{err}</div>}
        <div className="shout shout-info">
          {isGroup ? (
            <>A <strong>group payment</strong> is shared by everyone — the amount is added to the trip total and split equally. The leader will verify it.</>
          ) : (
            <>A <strong>self payment</strong> is your personal expense — it doesn't affect anyone else's balance. The leader will verify it.</>
          )}
        </div>
        <div className="field">
          <label className="label">Amount (₹)</label>
          <input className="input" type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label className="label">Place</label>
          <input className="input" value={place} onChange={e => setPlace(e.target.value)} placeholder="Hotel Taj, Dinner, etc." />
        </div>
        <div className="field">
          <label className="label">Comment <span style={{ color: 'var(--muted)', fontWeight: 400 }}>(optional)</span></label>
          <textarea className="textarea" value={comment} onChange={e => setComment(e.target.value)} placeholder="What does this cover?" />
        </div>
      </form>
    </Modal>
  );
}

function AddSettlement({ trip, target, myBalance, onClose, onCreated }) {
  const targetBal = trip.balances?.[target.user_id] || { net: 0 };
  const myOwes = myBalance ? Math.abs(Math.min(0, myBalance.net)) : 0;
  const targetOwed = Math.max(0, targetBal.net || 0);
  const suggested = Math.min(myOwes, targetOwed);
  const [amount, setAmount] = useState(suggested > 0 ? String(suggested) : '');
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    const amt = Number(amount);
    if (!amt || amt <= 0) { setErr('Enter a valid amount'); return; }
    setBusy(true);
    try {
      await api.addSettlement(trip.id, {
        to_user_id: target.user_id,
        amount: amt,
        comment: comment.trim() || null,
      });
      onCreated();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Pay ${target.name}`}
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button form="settle-form" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Submit Payment'}</button>
        </>
      }
    >
      <form id="settle-form" onSubmit={submit}>
        {err && <div className="shout shout-error">{err}</div>}
        <div className="shout shout-info">
          Paying <strong>{target.name}</strong> directly. They will confirm once they receive the money.
        </div>
        <div className="field">
          <label className="label">Amount to pay {target.name} (₹)</label>
          <input className="input" type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} autoFocus />
          {suggested > 0 && (
            <div className="trip-meta" style={{ fontSize: 12, marginTop: 4 }}>
              Suggested: <strong>₹{suggested.toLocaleString('en-IN')}</strong> (clears both balances)
            </div>
          )}
        </div>
        <div className="field">
          <label className="label">Comment <span style={{ color: 'var(--muted)', fontWeight: 400 }}>(optional)</span></label>
          <textarea className="textarea" value={comment} onChange={e => setComment(e.target.value)} placeholder="UPI / cash / etc" />
        </div>
      </form>
    </Modal>
  );
}

export default function App() {
  const [user, setUser] = useState(getUser());
  const [route, setRoute] = useState({ name: 'home' });

  useEffect(() => {
    const handler = () => setUser(null);
    window.addEventListener('trip-auth-changed', handler);
    return () => window.removeEventListener('trip-auth-changed', handler);
  }, []);

  useEffect(() => {
    if (!user) return;
    api.me().catch(() => {
      clearAuth();
      setUser(null);
    });
  }, [user]);

  const handleLogout = async () => {
    try { await api.logout(); } catch {}
    clearAuth();
    setUser(null);
    setRoute({ name: 'home' });
  };

  if (!user) {
    return (
      <div className="app">
        <Auth onAuth={setUser} />
      </div>
    );
  }

  return (
    <div className="app">
      <header className="header">
        <div>
          <div className="logo"><span className="logo-dot" />TRIP</div>
          <div className="tagline">Plan it. Split it. Settle it.</div>
        </div>
      </header>

      {route.name === 'home' && (
        <Home
          user={user}
          onOpen={(id) => setRoute({ name: 'trip', id })}
          onCreate={() => setRoute({ name: 'create' })}
          onLogout={handleLogout}
        />
      )}
      {route.name === 'create' && (
        <CreateTrip
          onClose={() => setRoute({ name: 'home' })}
          onCreate={(trip) => setRoute({ name: 'trip', id: trip.id })}
        />
      )}
      {route.name === 'trip' && (
        <TripDetail
          tripId={route.id}
          user={user}
          onBack={() => setRoute({ name: 'home' })}
        />
      )}
    </div>
  );
}
