class EnergyPriceCalculator {
  static getPrice() {
    return Math.floor(Math.random() * 5) + 100;
  }

  static calculateBill(kwhUsed) {
    const pricePerKwh = Math.floor(Math.random() * 5) + 100;
    return kwhUsed * pricePerKwh;
  }
}

module.exports = { EnergyPriceCalculator };
