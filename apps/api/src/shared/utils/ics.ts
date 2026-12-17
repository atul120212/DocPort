export interface IcsAppointmentInput {
  id: string;
  doctorName: string;
  clinicName: string;
  clinicAddress: string;
  patientName: string;
  startUtc: Date;
  endUtc: Date;
  lat?: number | null;
  lng?: number | null;
}

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export function buildAppointmentIcs(input: IcsAppointmentInput): string {
  const now = formatIcsUtc(new Date());
  const start = formatIcsUtc(input.startUtc);
  const end = formatIcsUtc(input.endUtc);
  const directions =
    input.lat != null && input.lng != null
      ? `https://www.google.com/maps/dir/?api=1&destination=${input.lat},${input.lng}`
      : '';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Aligarh Doctor Finder//Appointments//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:adf-${input.id}@aligarhdoctorfinder.in`,
    `DTSTAMP:${now}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeIcsText(`Appointment with ${input.doctorName} (${input.clinicName})`)}`,
    `LOCATION:${escapeIcsText(input.clinicAddress)}`,
    `DESCRIPTION:${escapeIcsText(
      `Patient: ${input.patientName}${directions ? `\nDirections: ${directions}` : ''}`,
    )}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.join('\r\n')}\r\n`;
}
