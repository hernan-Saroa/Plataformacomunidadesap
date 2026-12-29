/** Estado del periodo para mostrar. El valor interno (`planeacion`, `en_curso`…) no cambia. */
const NOMBRE: Record<string, string> = {
  planeacion: 'Planeación', concertacion: 'Concertación', en_curso: 'En curso', cerrado: 'Cerrado',
};
export const nombreEstadoPeriodo = (estado: string): string => NOMBRE[estado] ?? estado.replace('_', ' ');
