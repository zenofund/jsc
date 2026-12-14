import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateStaffDto } from './create-staff.dto';

describe('CreateStaffDto bank details', () => {
  it('requires a bank code, bank group, and 10-digit account number', async () => {
    const dto = plainToInstance(CreateStaffDto, {});
    const errors = await validate(dto);
    const bankFieldErrors = errors
      .filter((error) => ['bankCode', 'bankGroupId', 'accountNumber'].includes(error.property))
      .map((error) => error.property);

    expect(bankFieldErrors).toEqual(expect.arrayContaining([
      'bankCode',
      'bankGroupId',
      'accountNumber',
    ]));
  });

  it('rejects account numbers that are not 10 digits', async () => {
    const dto = plainToInstance(CreateStaffDto, {
      bankCode: '011',
      bankGroupId: '550e8400-e29b-41d4-a716-446655440000',
      accountNumber: '123456789',
    });
    const errors = await validate(dto);

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ property: 'accountNumber' }),
      ]),
    );
  });

  it('accepts valid required bank details', async () => {
    const dto = plainToInstance(CreateStaffDto, {
      bankCode: '011',
      bankGroupId: '550e8400-e29b-41d4-a716-446655440000',
      accountNumber: '0123456789',
    });
    const errors = await validate(dto);
    const bankFieldErrors = errors
      .filter((error) => ['bankCode', 'bankGroupId', 'accountNumber'].includes(error.property));

    expect(bankFieldErrors).toEqual([]);
  });
});
