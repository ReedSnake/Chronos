function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function buildBrandedEmail(url, locale, copy) {
  const language = locale === 'uk' ? 'uk' : 'en';
  const fallback = language === 'uk'
    ? 'Якщо кнопка не працює, скопіюйте це посилання та вставте його в браузер:'
    : 'If the button does not work, copy and paste this link into your browser:';
  const link = url.toString();
  const safeLink = escapeHtml(link);
  // Use the existing public frontend asset; never include invitation tokens or tracking parameters.
  const actionUrl = new URL(link);
  const logoUrl = actionUrl.protocol === 'https:' ? new URL('/chronos-logo.png', actionUrl.origin).href : null;
  const logoHtml = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" width="76" height="76" alt="" style="display:block;width:76px;height:76px;border:0;margin:0 auto 5px;">`
    : '';
  const details = copy.details || [];
  const text = [copy.heading, copy.intro, ...details.map(({ label, value }) => `${label}: ${value}`),
    copy.note, copy.expiry, fallback, link, copy.ignore].filter(Boolean).join('\n\n');
  const detailHtml = details.length ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background-color:#F5F8FB;border-radius:12px;table-layout:fixed;">
${details.map(({ label, value }) => `<tr><td style="padding:12px 16px;word-wrap:break-word;overflow-wrap:anywhere;"><div style="font-size:12px;color:#535B63;margin-bottom:5px;">${escapeHtml(label)}</div><div style="font-size:15px;line-height:1.5;font-weight:700;color:#303030;">${escapeHtml(value)}</div></td></tr>`).join('')}
</table>` : '';
  const noteHtml = copy.note ? `<p style="font-size:13px;line-height:1.6;color:#535B63;margin:0 0 24px;">${escapeHtml(copy.note)}</p>` : '';
  // Email clients commonly disable scripts and external styles; use inline CSS and tables.
  const html = `<!doctype html>
<html lang="${language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(copy.subject)}</title></head>
<body style="margin:0;padding:0;background-color:#E8EFF6;font-family:Arial,Helvetica,sans-serif;color:#303030;-webkit-text-size-adjust:100%;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#E8EFF6" style="background-color:#E8EFF6;">
<tr><td align="center" style="padding:32px 12px;">
<!--[if mso]><table role="presentation" width="520" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;">
<tr><td align="center" style="padding:0 0 20px;">
${logoHtml}
<span style="font-size:24px;font-weight:700;letter-spacing:-0.8px;color:#303030;">Chronos</span>
</td></tr>
<tr><td bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:20px;padding:34px 28px;">
<h1 style="font-size:27px;line-height:1.2;letter-spacing:-0.6px;margin:0 0 14px;text-align:center;color:#303030;">${escapeHtml(copy.heading)}</h1>
<p style="font-size:15px;line-height:1.65;color:#535B63;text-align:center;margin:0 0 25px;">${escapeHtml(copy.intro)}</p>
${detailHtml}${noteHtml}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td align="center" bgcolor="#F5BC5A" style="background-color:#F5BC5A;border-radius:12px;mso-padding-alt:15px 28px;">
<a href="${safeLink}" style="display:inline-block;padding:15px 28px;font-size:15px;font-weight:700;color:#303030;text-decoration:none;border-radius:12px;mso-padding-alt:0;">${escapeHtml(copy.button)}</a>
</td></tr></table>
</td></tr></table>
<p style="font-size:13px;line-height:1.5;text-align:center;color:#535B63;margin:15px 0 28px;">${escapeHtml(copy.expiry)}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="border-top:1px solid #E3E8ED;padding-top:22px;">
<p style="font-size:13px;line-height:1.6;margin:0 0 10px;color:#535B63;">${escapeHtml(fallback)}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;"><tr><td bgcolor="#F5F8FB" style="background-color:#F5F8FB;border-radius:10px;padding:12px;word-wrap:break-word;overflow-wrap:anywhere;word-break:break-all;">
<a href="${safeLink}" style="font-size:12px;line-height:1.7;color:#344D92;text-decoration:underline;word-wrap:break-word;overflow-wrap:anywhere;word-break:break-all;user-select:text;">${safeLink}</a>
</td></tr></table>
</td></tr></table>
</td></tr>
<tr><td align="center" style="padding:21px 12px 0;font-size:12px;line-height:1.6;color:#535B63;">${escapeHtml(copy.ignore)}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;

  return {
    subject: copy.subject,
    text,
    html,
  };
}

module.exports = { buildBrandedEmail };
