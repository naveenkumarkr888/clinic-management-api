import nodemailer from 'nodemailer';
import { config } from './config.js';

const { host, port, secure, user, password, from } = config.email;

const mailServer = nodemailer.createTransport({
  host,
  port,
  secure,
  auth: user ? { user, pass: password } : undefined,
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
});

/**
 * Sends an email without making the caller wait. The appointment is already saved at this point,
 * so a slow or broken mail server must not delay the response or turn it into an error.
 */
async function send(message) {
  try {
    await mailServer.sendMail({ from, ...message });
  } catch (error) {
    console.error(`Email "${message.subject}" was not sent: ${error.message}`);
  }
}

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'UTC',
});
const when = (appointment) => `${dateFormat.format(appointment.appointment_date)} (UTC)`;

export function emailDoctorAboutRequest(appointment) {
  send({
    to: { name: appointment.doctor_name, address: appointment.doctor_email },
    subject: 'New appointment request',
    text: [
      `Hello ${appointment.doctor_name},`,
      '',
      `${appointment.patient_name} has requested an appointment.`,
      '',
      `Date: ${when(appointment)}`,
      `Reason: ${appointment.reason}`,
      '',
      'Please log in to accept or reject the request.',
    ].join('\n'),
  });
}

export function emailPatientAboutDecision(appointment) {
  const decision = appointment.status === 'ACCEPTED' ? 'accepted' : 'rejected';
  send({
    to: { name: appointment.patient_name, address: appointment.patient_email },
    subject: `Your appointment request was ${decision}`,
    text: [
      `Hello ${appointment.patient_name},`,
      '',
      `${appointment.doctor_name} has ${decision} your appointment request.`,
      '',
      `Date: ${when(appointment)}`,
      `Reason: ${appointment.reason}`,
    ].join('\n'),
  });
}
