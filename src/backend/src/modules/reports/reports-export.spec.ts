import { ReportsService } from './reports.service';

describe('ReportsService export streaming', () => {
  it('fetches CSV rows in bounded pages and emits one header for the whole export', async () => {
    const service = new ReportsService({} as any, {} as any, {} as any);
    const firstPage = Array.from({ length: 500 }, (_, id) => ({ id, name: 'Staff' }));
    const secondPage = [{ id: 500, name: 'O"Brien' }];
    const fetchPage = jest
      .spyOn(service as any, 'fetchExportPage')
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce(secondPage);
    const config = {} as any;
    const chunks: string[] = [];

    for await (const chunk of (service as any).generateCsvChunks(config, 501)) {
      chunks.push(chunk);
    }

    const csv = chunks.join('');
    expect(fetchPage).toHaveBeenNthCalledWith(1, config, 500, 0);
    expect(fetchPage).toHaveBeenNthCalledWith(2, config, 1, 500);
    expect(csv.match(/^id,name/gm)).toHaveLength(1);
    expect(csv).toContain('"500","O""Brien"');
  });
});
