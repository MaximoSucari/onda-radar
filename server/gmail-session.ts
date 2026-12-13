import { ImapFlow } from 'imapflow'
import nodemailer from 'nodemailer'
import { singleAddress } from '../src/quotes.ts'

// Verify credentials against Google only. Do not persist them, send mail, or open a mailbox.
export async function verifyGmail(user: string, password: string): Promise<void> {
  if (typeof user !== 'string' || /[\p{Cc}\p{Cf}]/u.test(user) || !singleAddress(user.trim()))
    throw Error('Indicá una dirección de correo válida.')
  if (
    typeof password !== 'string' ||
    password.length > 64 ||
    !/^[a-zA-Z]{16}$/.test(password.replace(/ /g, ''))
  )
    throw Error('Ingresá la contraseña de aplicación de Google de 16 letras.')
  const connection = {
    secure: true,
    auth: { user: user.trim(), pass: password.replace(/ /g, '') },
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' as const },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    logger: false as const,
  }
  try {
    const smtp = nodemailer.createTransport({
      ...connection,
      host: 'smtp.gmail.com',
      port: 465,
      forceAuth: true,
      debug: false,
      disableFileAccess: true,
      disableUrlAccess: true,
    })
    try {
      if (!(await smtp.verify())) throw Error()
    } finally {
      smtp.close()
    }
  } catch {
    throw Error('Google no confirmó el acceso SMTP. Revisá la cuenta y la contraseña de aplicación.')
  }
  try {
    const imap = new ImapFlow({
      ...connection,
      host: 'imap.gmail.com',
      port: 993,
      verifyOnly: true,
      includeMailboxes: false,
      disableAutoIdle: true,
    })
    imap.on('error', () => imap.close())
    try {
      // ImapFlow verifyOnly runs LOGOUT before connect resolves, retaining the auth result.
      await imap.connect()
      if (!imap.authenticated) throw Error()
    } finally {
      imap.close()
    }
  } catch {
    throw Error('Google no confirmó el acceso IMAP. Revisá los permisos de la cuenta.')
  }
}
