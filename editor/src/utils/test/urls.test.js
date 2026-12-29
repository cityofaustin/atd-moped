import { isValidUrl, makeUrlValid } from "../urls";

const httpAddress = "http://www.austintexas.gov";
const httpsAddress = "https://www.austintexas.gov";
const wwwOnlyAddress = "www.austintexas.gov";
const justLetters = "fjdksaljfdlksa";
const noWWWAddress = "austintexas.gov";

describe("isValidUrl()", () => {
  it("validates a url using Yup", () => {
    expect(isValidUrl(httpAddress)).toBe(true);
    expect(isValidUrl(httpsAddress)).toBe(true);
    expect(isValidUrl(wwwOnlyAddress)).toBe(false);
    expect(isValidUrl(justLetters)).toBe(false);
  });

  /* ProjectFileLink shows anything that isn't a valid URL as a copyable
   * network path instead of a hyperlink. QA sheet row 100. */
  it("treats network paths as not URLs", () => {
    expect(isValidUrl("G:/this/is/my/folder")).toBe(false);
    expect(isValidUrl("G:\\this\\is\\my\\folder")).toBe(false);
    expect(isValidUrl("\\\\coacd.org\\dfs\\ATD\\plans")).toBe(false);
  });
});

describe("makeUrlValid()", () => {
  it("tries to make a url valid", () => {
    expect(makeUrlValid(httpAddress)).toBe(httpAddress);
    expect(makeUrlValid(httpsAddress)).toBe(httpsAddress);
    expect(makeUrlValid(wwwOnlyAddress)).toBe("https://www.austintexas.gov");
    expect(makeUrlValid(noWWWAddress)).toBe("https://austintexas.gov");
    expect(makeUrlValid(justLetters)).toBe(justLetters);
  });
});
