import { describe, expect, it } from 'vitest';
import { HOPS, SYMPTOMS, triage, type HopId, type SymptomId } from './statusTriage';

const stateOf = (symptomId: SymptomId, hop: HopId) => triage({ symptomId }).path.find((view) => view.hop.id === hop)?.state;

describe('the symptom list', () => {
  it('covers the eleven symptoms the reader can pick, each once', () => {
    expect(SYMPTOMS.map((symptom) => symptom.id)).toEqual(['401', '403', '404', '502', '503', '504', 'refused', 'timeout', 'reset', 'nxdomain', 'certificate']);
  });

  it.each(SYMPTOMS.map((symptom) => [symptom.id, symptom] as const))('%s points at real hops and is never both suspect and ruled out', (_id, symptom) => {
    const hopIds = HOPS.map((hop) => hop.id);
    const suspects = symptom.suspects.map((suspect) => suspect.hop);
    const ruledOut = symptom.ruledOut.flatMap((entry) => entry.hops);
    expect(suspects.length).toBeGreaterThan(0);
    expect([...suspects, ...ruledOut].every((hop) => hopIds.includes(hop))).toBe(true);
    expect(suspects.filter((hop) => ruledOut.includes(hop))).toEqual([]);
    expect(new Set(suspects).size).toBe(suspects.length);
  });

  it.each(SYMPTOMS.map((symptom) => [symptom.id, symptom] as const))('%s has a command to run and a line on reading it', (_id, symptom) => {
    expect(symptom.command.run.trim()).not.toBe('');
    expect(symptom.command.read.trim()).not.toBe('');
  });
});

describe('triage', () => {
  it('marks the first suspect as likely and the others as possible', () => {
    expect(stateOf('503', 'service')).toBe('likely');
    expect(stateOf('503', 'lb')).toBe('possible');
    expect(stateOf('503', 'pod')).toBe('possible');
  });

  it('keeps one likely hop per symptom', () => {
    for (const symptom of SYMPTOMS) {
      const likely = triage({ symptomId: symptom.id }).path.filter((view) => view.state === 'likely');
      expect(likely).toHaveLength(1);
    }
  });

  it('puts a 502 on the pod and a 504 on the pod with the partner as a second place to look', () => {
    expect(stateOf('502', 'pod')).toBe('likely');
    expect(stateOf('504', 'pod')).toBe('likely');
    expect(stateOf('504', 'partner')).toBe('possible');
  });

  it('rules out the lookup, the connection and the handshake for any HTTP status', () => {
    for (const symptomId of ['401', '403', '404', '502', '503', '504'] as const) {
      expect(['dns', 'tcp', 'tls'].map((hop) => stateOf(symptomId, hop as HopId))).toEqual(['ruled-out', 'ruled-out', 'ruled-out']);
    }
  });

  it('says a name that did not resolve stopped the request at DNS, so every later hop is ruled out', () => {
    expect(stateOf('nxdomain', 'dns')).toBe('likely');
    expect(stateOf('nxdomain', 'tcp')).toBe('ruled-out');
    expect(stateOf('nxdomain', 'partner')).toBe('ruled-out');
  });

  it('tells a silent drop from an instant refusal', () => {
    expect(stateOf('timeout', 'tcp')).toBe('likely');
    expect(stateOf('refused', 'pod')).toBe('likely');
    expect(stateOf('refused', 'dns')).toBe('ruled-out');
  });

  it('sends a certificate error to the handshake and rules out the app', () => {
    expect(stateOf('certificate', 'tls')).toBe('likely');
    expect(stateOf('certificate', 'pod')).toBe('ruled-out');
  });

  it('gives only suspects a note on what to look for', () => {
    const { path } = triage({ symptomId: '502' });
    expect(path.filter((view) => view.look !== null).map((view) => view.hop.id)).toEqual(['ingress', 'service', 'pod']);
  });
});
