/* pickier-disable no-console */
// Helper to create consistent pickier mocks across all tests
// Since bunfig is always available, pickier should have all these methods

export function createPickierMock(overrides: Partial<any> = {}): Record<string, any> {
  return {
    defaultConfig: {},
    formatCode: (text: string): string => text,
    fixText: async (text: string): Promise<string> => text,
    lintText: async (): Promise<any[]> => [],
    runLintProgrammatic: async (): Promise<{ errors: number, warnings: number, issues: any[] }> => ({ errors: 0, warnings: 0, issues: [] }),
    // eslint-disable-next-line no-console
    runLint: async (): Promise<void> => { console.log(JSON.stringify({ errors: 0, warnings: 0, issues: [] })) },
    ...overrides,
  }
}
