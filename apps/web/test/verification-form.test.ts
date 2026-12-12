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
  it('asks for four papers when owned and five when rented', () => {
    expect(toCaseInput(EMPTY_VERIFY, {}).documents).toHaveLength(4);
    expect(toCaseInput({ ...EMPTY_VERIFY, rented: true }, {}).documents).toHaveLength(5);
  });

  it('leaves blanks as null and reads only the details a paper carries', () => {
    const form: VerifyForm = {
      ...EMPTY_VERIFY,
      docs: {
        vehicle_registration: { ...EMPTY_DOC, plateNumber: ' H 1 ', holderName: ' ' },
        driver_photo: { ...EMPTY_DOC, plateNumber: 'ignored' },
      },
    };
    const docs = toCaseInput(form, { vehicle_registration: photo }).documents;
    expect(docs.find((d) => d.kind === 'vehicle_registration')).toMatchObject({
      plateNumber: 'H 1',
      holderName: null,
      evidence: photo,
    });
    expect(docs.find((d) => d.kind === 'driver_photo')).toMatchObject({ plateNumber: null });
  });

  it('needs make, model and year together before it gives the registration a vehicle', () => {
    const base = { ...EMPTY_DOC, make: 'Toyota', model: 'Noah' };
    const at = (year: string) =>
      toCaseInput({ ...EMPTY_VERIFY, docs: { vehicle_registration: { ...base, year } } }, {})
        .documents[0];
    expect(at('')?.vehicle).toBeNull();
    expect(at('2018')?.vehicle).toEqual({ make: 'Toyota', model: 'Noah', year: 2018 });
  });

  it('feeds the domain checks, so an empty form lists every document as missing', () => {
    const report = runAutomatedChecks(toCaseInput(EMPTY_VERIFY, {} as Photos), '2027-01-10');
    expect(report.findings.filter((f) => f.code === 'MISSING_DOCUMENT')).toHaveLength(4);
  });
});

describe('parseVerifyForm', () => {
  it('round-trips what was saved', () => {
    const form: VerifyForm = {
      ...EMPTY_VERIFY,
      driverName: 'John Smith',
      rented: true,
      docs: { hire_insurance: { ...EMPTY_DOC, coversHire: true, expiresOn: '2027-09-30' } },
    };
    expect(parseVerifyForm(JSON.stringify(form))).toEqual(form);
  });

  it('ignores damaged or foreign data', () => {
    expect(parseVerifyForm(null)).toBeNull();
    expect(parseVerifyForm('not json')).toBeNull();
    expect(parseVerifyForm('[1,2]')).toBeNull();
    const odd = parseVerifyForm(
      '{"driverName":5,"rented":"yes","docs":{"hire_insurance":{"coversHire":"y"}}}',
    );
    expect(odd).toMatchObject({ driverName: '', rented: false });
    expect(odd?.docs.hire_insurance?.coversHire).toBeNull();
  });
});
