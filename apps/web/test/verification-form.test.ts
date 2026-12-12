import { describe, expect, it } from 'vitest';
import { runAutomatedChecks } from '@windscreen/domain';
import {
  EMPTY_DOC,
  EMPTY_VERIFY,
  parseVerifyForm,
  toCaseInput,
  type Photos,
  type VerifyForm,
} from '../src/lib/verification-form.ts';

const photo = { fileName: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 1000 };

describe('toCaseInput', () => {
  it('asks for six documents when owned and seven when rented', () => {
    expect(toCaseInput(EMPTY_VERIFY, {}).documents).toHaveLength(6);
    expect(toCaseInput({ ...EMPTY_VERIFY, rented: true }, {}).documents).toHaveLength(7);
  });

  it('leaves blanks as null and reads only the details a document carries', () => {
    const form: VerifyForm = {
      ...EMPTY_VERIFY,
      docs: { vehicle_photo: { ...EMPTY_DOC, plateNumber: ' H 1 ', holderName: 'ignored' } },
    };
    const photoDoc = toCaseInput(form, { vehicle_photo: photo }).documents.find(
      (d) => d.kind === 'vehicle_photo',
    );
    expect(photoDoc).toMatchObject({ plateNumber: 'H 1', holderName: null, evidence: photo });
  });

  it('needs make, model and year together before it gives the registration a vehicle', () => {
    const base = { ...EMPTY_DOC, make: 'Toyota', model: 'Noah' };
    const at = (year: string) =>
      toCaseInput({ ...EMPTY_VERIFY, docs: { registration: { ...base, year } } }, {}).documents[0];
    expect(at('')?.vehicle).toBeNull();
    expect(at('2018')?.vehicle).toEqual({ make: 'Toyota', model: 'Noah', year: 2018 });
  });

  it('feeds the domain checks, so an empty form lists every document as missing', () => {
    const report = runAutomatedChecks(toCaseInput(EMPTY_VERIFY, {} as Photos), '2027-01-10');
    expect(report.findings.filter((f) => f.code === 'MISSING_DOCUMENT')).toHaveLength(6);
  });
});

describe('parseVerifyForm', () => {
  it('round-trips what was saved', () => {
    const form: VerifyForm = {
      ...EMPTY_VERIFY,
      driverName: 'John Smith',
      rented: true,
      docs: { insurance: { ...EMPTY_DOC, coversHire: true, expiresOn: '2027-09-30' } },
    };
    expect(parseVerifyForm(JSON.stringify(form))).toEqual(form);
  });

  it('ignores damaged or foreign data', () => {
    expect(parseVerifyForm(null)).toBeNull();
    expect(parseVerifyForm('not json')).toBeNull();
    expect(parseVerifyForm('[1,2]')).toBeNull();
    const odd = parseVerifyForm(
      '{"driverName":5,"rented":"yes","docs":{"insurance":{"coversHire":"y"}}}',
    );
    expect(odd).toMatchObject({ driverName: '', rented: false });
    expect(odd?.docs.insurance?.coversHire).toBeNull();
  });
});
