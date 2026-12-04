import { TablerIcon } from '../components/layout/TablerIcon';
import { validateAuthForm } from '../components/auth/authValidation';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { applicationContainer } from '../app/applicationContainer';
import { ResendVerificationForm } from '../components/auth/ResendVerificationForm';
import { InteractiveAuth, PasswordField } from '../components/auth/InteractiveAuth';
import { useLocale } from '../i18n/LocaleProvider';
import { getLocalizedApiError } from '../i18n/apiErrors';
import { formatCountryName } from '../i18n/formatters';
import { getDeviceTimeZone } from '../utils/timeZone';

export function RegisterPage() {
  const location = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showResend, setShowResend] = useState(false);
  const { localizedPath, locale, t } = useLocale();
  const [country, setCountry] = useState('');
  const [timeZone, setTimeZone] = useState(getDeviceTimeZone);
  const [countries, setCountries] = useState([]);
  const [timeZones, setTimeZones] = useState([]);
  const [locationLoading, setLocationLoading] = useState(true);
  const [locationError, setLocationError] = useState(false);
  const [locationReload, setLocationReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLocationLoading(true);
    setLocationError(false);
    async function loadOptions() {
      try {
        const zones = typeof Intl.supportedValuesOf === 'function'
          ? Intl.supportedValuesOf('timeZone')
          : await applicationContainer.timeZoneService.getAvailableTimeZones();
        const supportedCountries = await applicationContainer.countryService.getAvailableCountries();
        if (!active) return;
        setCountries(supportedCountries);
        setTimeZones([...new Set(['UTC', getDeviceTimeZone(), ...zones])].sort());
      } catch {
        if (active) setLocationError(true);
      } finally {
        if (active) setLocationLoading(false);
      }
    }
    void loadOptions();
    return () => { active = false; };
  }, [locationReload]);

  const localizedCountries = countries.map(item => ({
    ...item, displayName: formatCountryName(item.countryCode, locale, item.name),
  })).sort((a, b) => a.displayName.localeCompare(b.displayName, locale));

  async function handleSubmit(event) {
    event.preventDefault();
    const validation = validateAuthForm(event.currentTarget, t);
    if (validation) { setError(validation); setStatus(''); return; }
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim()) ||
        password.length < 10 || new TextEncoder().encode(password).length > 72) {
      setError(t('register.validationError'));
      return;
    }
    if (locationLoading || locationError || !countries.some(item => item.countryCode === country) || !timeZones.includes(timeZone)) {
      setError(t('register.locationRequired'));
      return;
    }
    setSubmitting(true);
    setError('');
    setStatus('');
    try {
      const result = await applicationContainer.authService.register({ name: name.trim(), email: email.trim(), password, country, timeZone });
      setStatus(t(`authMessages.${result.messageCode}`));
      setShowResend(true);
      setPassword('');
    } catch (requestError) {
      setError(getLocalizedApiError(requestError, t, 'register.error'));
      if (requestError.statusCode === 409 || requestError.code === 'EMAIL_DELIVERY_FAILED') setShowResend(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <InteractiveAuth variant="register" title={t('register.title')} error={error} submitting={submitting} success={status}>
      {({ visible, setVisible, setFocus }) => <>

        <form className="auth-form register-auth-form" onSubmit={handleSubmit} noValidate>
          <label htmlFor="register-name">{t('register.name')}</label>
          <input id="register-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} autoComplete="name" />
          <label htmlFor="register-email">{t('common.email')}</label>
          <input id="register-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} autoComplete="email" />
          <label htmlFor="register-password">{t('register.password')}</label>
          <PasswordField id="register-password" visible={visible} setVisible={setVisible} setFocus={setFocus} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={10} autoComplete="new-password" aria-describedby="register-password-hint" />
          <small className="register-password-hint" id="register-password-hint">{t('chronosUx.registerPasswordHint')}</small>
          <div className="register-location-fields">
            <div>
              <label htmlFor="register-country">{t('account.country.title')}</label>
              <div className="register-select"><TablerIcon name="world" size={17}/><select id="register-country" value={country} onChange={event => setCountry(event.target.value)} required autoComplete="country" disabled={locationLoading || locationError}>
                <option value="">{t('account.country.select')}</option>
                {localizedCountries.map(item => <option key={item.countryCode} value={item.countryCode}>{item.displayName}</option>)}
              </select><TablerIcon name="chevron-down" size={14}/></div>
            </div>
            <div>
              <label htmlFor="register-time-zone">{t('register.timeZone')}</label>
              <div className="register-select"><TablerIcon name="clock" size={17}/><select id="register-time-zone" value={timeZone} onChange={event => setTimeZone(event.target.value)} required disabled={locationLoading || locationError}>
                {(timeZones.length ? timeZones : [timeZone]).map(zone => <option key={zone} value={zone}>{(zone==='Europe/Kiev'?'Europe/Kyiv':zone).replaceAll('_', ' ')}</option>)}
              </select><TablerIcon name="chevron-down" size={14}/></div>
            </div>
          </div>
          {locationLoading && <small role="status">{t('register.locationLoading')}</small>}
          {locationError && <div className="register-location-error"><small role="alert">{t('register.locationUnavailable')}</small><button type="button" onClick={() => setLocationReload(value => value + 1)}>{t('common.retry')}</button></div>}
          <button type="submit" disabled={submitting || locationLoading || locationError}>{submitting ? t('register.submitting') : t('register.submit')}</button>
        </form>
        {status && <p className="auth-message auth-message-success" role="status">{status}</p>}
        {error && <p className="auth-message auth-message-error" role="alert">{error}</p>}
        {showResend && <ResendVerificationForm initialEmail={email} />}
        <p className="register-sign-in">{t('chronosUx.registerAlready')} <Link to={localizedPath('/login')} state={location.state}>{t('common.signIn')}</Link></p>
    </>}
    </InteractiveAuth>
  );
}
