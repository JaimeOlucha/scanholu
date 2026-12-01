import type { UserProfile } from '../user/model';

export type DocBlockType =
  | 'title'
  | 'heading'
  | 'para'
  | 'list'
  | 'meta'
  | 'sign'
  | 'sign2'
  | 'divider'
  | 'spacer';

export interface DocBlock {
  id: string;
  type: DocBlockType;
  text: string;
  align?: 'left' | 'center' | 'right';
  sigId?: string | null;
}

export interface TemplateBlockSeed {
  type: DocBlockType;
  text: string;
  align?: 'left' | 'center' | 'right';
}

export interface DocumentTemplate {
  id: string;
  name: string;
  icon: string;
  desc: string;
  blocks: TemplateBlockSeed[];
}

export const BLOCK_PALETTE: Array<{ type: DocBlockType; label: string; icon: string }> = [
  { type: 'title', label: 'Título', icon: 'title' },
  { type: 'heading', label: 'Encabezado', icon: 'format_h2' },
  { type: 'para', label: 'Párrafo', icon: 'notes' },
  { type: 'list', label: 'Lista', icon: 'format_list_bulleted' },
  { type: 'meta', label: 'Lugar y fecha', icon: 'event' },
  { type: 'sign', label: 'Firma', icon: 'signature' },
  { type: 'sign2', label: 'Dos firmas', icon: 'group' },
  { type: 'divider', label: 'Separador', icon: 'horizontal_rule' },
  { type: 'spacer', label: 'Espacio', icon: 'expand' },
];

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'justificante',
    name: 'Justificante',
    icon: 'verified',
    desc: 'Asistencia, cita o ausencia',
    blocks: [
      { type: 'title', text: 'JUSTIFICANTE', align: 'center' },
      { type: 'para', text: 'D./Dña. {nombre}, con DNI {dni}, en calidad de [cargo] de {empresa},' },
      { type: 'heading', text: 'CERTIFICA' },
      {
        type: 'para',
        text: 'Que D./Dña. [nombre de la persona], con DNI [DNI], ha asistido el día [fecha] desde las [hora] hasta las [hora] a [motivo o lugar].',
      },
      { type: 'para', text: 'Y para que conste a los efectos oportunos, se expide el presente justificante.' },
      { type: 'meta', text: 'En {ciudad}, a {fecha}', align: 'right' },
      { type: 'sign', text: 'Fdo.: {nombre}', align: 'right' },
    ],
  },
  {
    id: 'autorizacion',
    name: 'Autorización',
    icon: 'how_to_reg',
    desc: 'Para que otra persona actúe por ti',
    blocks: [
      { type: 'title', text: 'AUTORIZACIÓN', align: 'center' },
      { type: 'para', text: 'Yo, {nombre}, mayor de edad, con DNI {dni} y domicilio en [dirección],' },
      { type: 'heading', text: 'AUTORIZO' },
      {
        type: 'para',
        text: 'A D./Dña. [nombre de la persona autorizada], con DNI [DNI], para que en mi nombre y representación pueda [gestión: recoger documentación, realizar trámites…] ante [entidad u organismo].',
      },
      { type: 'para', text: 'Esta autorización es válida [para el día / hasta el] [fecha].' },
      { type: 'meta', text: 'En {ciudad}, a {fecha}', align: 'right' },
      { type: 'sign2', text: 'Firma del autorizante|Firma del autorizado' },
    ],
  },
  {
    id: 'recibo',
    name: 'Recibo',
    icon: 'receipt_long',
    desc: 'Confirma un pago recibido',
    blocks: [
      { type: 'title', text: 'RECIBO' },
      { type: 'meta', text: 'Nº [0001] · {fecha}' },
      {
        type: 'para',
        text: 'He recibido de D./Dña. [nombre del pagador], con DNI [DNI], la cantidad de [importe] € ([importe en letra] euros) en concepto de [concepto].',
      },
      { type: 'para', text: 'Forma de pago: [efectivo / transferencia / bizum].' },
      { type: 'meta', text: 'En {ciudad}, a {fecha}', align: 'right' },
      { type: 'sign', text: 'Recibí: {nombre} · DNI {dni}', align: 'right' },
    ],
  },
  {
    id: 'carta',
    name: 'Carta formal',
    icon: 'mail',
    desc: 'Solicitudes, quejas, comunicaciones',
    blocks: [
      { type: 'meta', text: '{nombre}\n[Dirección]\n[Teléfono · Email]' },
      { type: 'meta', text: '[Destinatario]\n[Empresa u organismo]\n[Dirección]', align: 'right' },
      { type: 'meta', text: '{ciudad}, a {fecha}', align: 'right' },
      { type: 'heading', text: 'Asunto: [asunto]' },
      { type: 'para', text: 'Estimado/a Sr./Sra. [apellido]:' },
      { type: 'para', text: '[Escribe aquí el cuerpo de la carta.]' },
      { type: 'para', text: 'Quedo a su disposición para cualquier aclaración.\n\nAtentamente,' },
      { type: 'sign', text: '{nombre}' },
    ],
  },
  {
    id: 'declaracion',
    name: 'Declaración responsable',
    icon: 'gavel',
    desc: 'Declara hechos bajo tu responsabilidad',
    blocks: [
      { type: 'title', text: 'DECLARACIÓN RESPONSABLE', align: 'center' },
      {
        type: 'para',
        text: 'D./Dña. {nombre}, con DNI {dni} y domicilio a efectos de notificaciones en [dirección],',
      },
      { type: 'heading', text: 'DECLARA BAJO SU RESPONSABILIDAD' },
      {
        type: 'list',
        text: 'Que [primer hecho que se declara].\nQue [segundo hecho que se declara].\nQue se compromete a mantener el cumplimiento de lo anterior durante [periodo] y a comunicar cualquier modificación.',
      },
      { type: 'para', text: 'Y para que así conste, firma la presente declaración.' },
      { type: 'meta', text: 'En {ciudad}, a {fecha}', align: 'right' },
      { type: 'sign', text: 'Fdo.: {nombre}', align: 'right' },
    ],
  },
  {
    id: 'contrato',
    name: 'Contrato simple',
    icon: 'handshake',
    desc: 'Acuerdo entre dos partes',
    blocks: [
      { type: 'title', text: 'CONTRATO DE [TIPO]', align: 'center' },
      { type: 'meta', text: 'En {ciudad}, a {fecha}', align: 'center' },
      { type: 'heading', text: 'REUNIDOS' },
      {
        type: 'para',
        text: 'De una parte, {nombre}, con DNI {dni} (en adelante, «la Parte A»).\nDe otra parte, [nombre], con DNI [DNI] (en adelante, «la Parte B»).',
      },
      { type: 'para', text: 'Ambas partes se reconocen capacidad legal suficiente para obligarse y' },
      { type: 'heading', text: 'ACUERDAN' },
      {
        type: 'list',
        text: 'Objeto: [descripción del servicio o bien].\nPrecio: [importe] €, pagadero [forma y plazos].\nDuración: desde el [fecha] hasta el [fecha].\nObligaciones: [obligaciones principales de cada parte].\nResolución: cualquiera de las partes podrá resolver este contrato con un preaviso de [días] días.',
      },
      { type: 'para', text: 'Y en prueba de conformidad, firman el presente documento por duplicado.' },
      { type: 'sign2', text: 'Parte A · {nombre}|Parte B · [nombre]' },
    ],
  },
  {
    id: 'blank',
    name: 'En blanco',
    icon: 'note_add',
    desc: 'Empieza desde cero',
    blocks: [
      { type: 'title', text: '' },
      { type: 'para', text: '' },
    ],
  },
];

export const PLACEHOLDER_RE = /\[[^\]\n]*\]/g;

export function interpolateTemplateText(
  text: string,
  profile: UserProfile,
  formattedLongDate: string,
): string {
  return String(text || '')
    .replace(/\{nombre\}/g, profile.name?.trim() || '[tu nombre]')
    .replace(/\{dni\}/g, profile.dni?.trim() || '[DNI]')
    .replace(/\{ciudad\}/g, profile.city?.trim() || '[ciudad]')
    .replace(/\{empresa\}/g, profile.company?.trim() || '[empresa]')
    .replace(/\{fecha\}/g, formattedLongDate);
}

export interface PlaceholderHit {
  blockId: string;
  blockIndex: number;
  start: number;
  end: number;
}

export function findBlockPlaceholders(blocks: DocBlock[]): PlaceholderHit[] {
  const hits: PlaceholderHit[] = [];
  blocks.forEach((b, bi) => {
    const re = new RegExp(PLACEHOLDER_RE.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(b.text || '')) !== null) {
      hits.push({ blockId: b.id, blockIndex: bi, start: m.index, end: m.index + m[0].length });
    }
  });
  return hits;
}
