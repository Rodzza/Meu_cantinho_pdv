import { describe, expect, it } from 'vitest';
import { conta, lerQuantidade, lerReais, quantidade, reais, totalItem } from './formato';

describe('formato', () => {
  it('lê reais como se digita no Brasil', () => {
    expect(lerReais('6')).toBe(600);
    expect(lerReais('1.234,56')).toBe(123456);
    expect(lerReais('R$ 0,5')).toBe(50);
    expect(lerReais('abc')).toBeNull();
    expect(reais(123456)).toBe('R$ 1.234,56');
  });

  it('lê quantidade por unidade e por metro', () => {
    expect(lerQuantidade('3', 'un')).toBe(3000);
    expect(lerQuantidade('1,5', 'un')).toBeNull();
    expect(lerQuantidade('1,5', 'm')).toBe(1500);
    expect(lerQuantidade('0,25', 'm')).toBe(250);
    expect(lerQuantidade('0', 'm')).toBeNull();
    expect(quantidade(1500, 'm')).toBe('1,5 m');
    expect(quantidade(3000, 'un')).toBe('3 un');
  });

  it('calcula o item igual ao servidor', () => {
    expect(totalItem(150, 1500)).toBe(225);
    expect(totalItem(250, 333)).toBe(83);
  });

  it('calcula falta e troco só do dinheiro', () => {
    expect(conta(1850, [{ forma: 'dinheiro', valor: 2000 }])).toMatchObject({ falta: 0, troco: 150 });
    expect(conta(5000, [{ forma: 'pix', valor: 3000 }])).toMatchObject({ falta: 2000, troco: 0 });
    expect(conta(1000, [{ forma: 'credito', valor: 1500 }]).cartaoPassou).toBe(true);
  });
});
