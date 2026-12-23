/** Duración de una sesión en horas ('HH:MM' o 'HH:MM:SS'). */
export function duracionHoras(inicio: string, fin: string): number {
  const min = (h: string) => { const [a, b] = String(h).split(':').map(Number); return a * 60 + (b || 0); };
  return Math.max(0, (min(fin) - min(inicio)) / 60);
}

/**
 * Reparte `total` horas entre las sesiones de un grupo según su peso, en décimas y con suma
 * EXACTA (QA-19). Repartir por igual y redondear cada parte daba 34,7 h a una sesión de 20
 * minutos y 104,1 h en vez de 104. Las décimas sobrantes van a los restos mayores; con restos
 * iguales, a la primera. Sin pesos, por igual.
 */
export function repartirHoras(total: number, pesos: readonly number[]): number[] {
  if (!pesos.length) return [];
  const decimas = Math.round(total * 10);
  const suma = pesos.reduce((s, p) => s + p, 0);
  const exactas = pesos.map((p) => (suma > 0 ? (decimas * p) / suma : decimas / pesos.length));
  const partes = exactas.map(Math.floor);
  const faltan = decimas - partes.reduce((s, p) => s + p, 0);
  exactas.map((e, i) => ({ i, resto: e - partes[i] }))
    .sort((a, b) => b.resto - a.resto || a.i - b.i)
    .slice(0, faltan)
    .forEach(({ i }) => { partes[i] += 1; });
  return partes.map((p) => p / 10);
}
