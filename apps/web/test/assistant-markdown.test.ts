import { describe, expect, it } from 'vitest';
import { delatex } from '../components/assistant/delatex';

describe('asistente: limpieza de LaTeX', () => {
  it('convierte flechas y operadores dentro de $…$', () => {
    expect(delatex('Riesgo Inherente $\\rightarrow$ Controles $\\rightarrow$ Residual')).toBe(
      'Riesgo Inherente → Controles → Residual',
    );
    expect(delatex('$P \\times I$ y $R \\leq 4$')).toBe('P × I y R ≤ 4');
  });

  it('quita \\text{} y fracciones', () => {
    expect(delatex('$\\text{Riesgo} = \\frac{a}{b}$')).toBe('Riesgo = a / b');
  });

  it('no toca montos en dólares ni texto normal', () => {
    expect(delatex('Cuesta $10 y luego $20 al mes')).toBe('Cuesta $10 y luego $20 al mes');
  });

  it('convierte comandos sueltos sin $', () => {
    expect(delatex('A \\rightarrow B')).toBe('A → B');
  });
});
