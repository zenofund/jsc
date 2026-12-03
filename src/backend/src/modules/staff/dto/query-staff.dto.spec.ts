import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { QueryStaffDto } from './query-staff.dto';

describe('QueryStaffDto', () => {
  it('rejects page sizes above the resource limit', async () => {
    const dto = plainToInstance(QueryStaffDto, { limit: 101 });

    await expect(validate(dto)).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ property: 'limit' }),
      ]),
    );
  });

  it('accepts the maximum page size', async () => {
    const dto = plainToInstance(QueryStaffDto, { limit: 100 });

    await expect(validate(dto)).resolves.toEqual([]);
  });
});
