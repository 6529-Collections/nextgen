const { expect } = require("chai")
const { vectors } = require("../verification/payout.json")
const { payout, expected } = require("./fixtures/payout")

describe("Payout rounding", function () {
  for (const vector of vectors) {
    it("settles five shares from " + vector.amount + " wei", async function () {
      expect(await payout(vector)).to.deep.equal(expected(vector))
    })
  }
})
