import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import { migrarAsignadosTutorAEmpresa } from '../src/lib/db.ts';

// GF-115: lo asignado a un tutor de empresa pasa a su empresa.
describe('migración de asignados del tutor a su empresa (v16)', () => {
  const base = () => {
    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE tareas (id INTEGER PRIMARY KEY);
      CREATE TABLE empresa_tutores (id INTEGER PRIMARY KEY, empresaId INTEGER NOT NULL);
      CREATE TABLE tarea_asignados (
        tareaId INTEGER NOT NULL,
        tipo TEXT NOT NULL CHECK (tipo IN ('profesor','centro','empresa','tutor','alumno','contacto')),
        refId INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (tareaId, tipo, refId)
      );
      INSERT INTO tareas (id) VALUES (1), (2), (3);
      INSERT INTO empresa_tutores (id, empresaId) VALUES (10, 5), (11, 5);
      -- 1: solo un tutor. 2: dos tutores de la misma empresa y ya la empresa.
      -- 3: un tutor que ya no existe, y un alumno.
      INSERT INTO tarea_asignados VALUES (1, 'tutor', 10), (2, 'tutor', 10), (2, 'tutor', 11), (2, 'empresa', 5), (2, 'profesor', 0), (3, 'tutor', 99), (3, 'alumno', 7);
    `);
    return db;
  };
  const filas = (db: any) => db.prepare('SELECT tareaId, tipo, refId FROM tarea_asignados ORDER BY tareaId, tipo, refId').all();

  it('cada tutor pasa a su empresa, sin duplicar, y el que no existe se quita', () => {
    const db = base();
    migrarAsignadosTutorAEmpresa(db);
    expect(filas(db)).toEqual([
      { tareaId: 1, tipo: 'empresa', refId: 5 },
      { tareaId: 2, tipo: 'empresa', refId: 5 },
      { tareaId: 2, tipo: 'profesor', refId: 0 },
      { tareaId: 3, tipo: 'alumno', refId: 7 },
    ]);
  });

  it('después no se puede guardar un tutor como asignado', () => {
    const db = base();
    migrarAsignadosTutorAEmpresa(db);
    expect(() => db.prepare("INSERT INTO tarea_asignados VALUES (1, 'tutor', 10)").run()).toThrow(/CHECK/);
  });
});
