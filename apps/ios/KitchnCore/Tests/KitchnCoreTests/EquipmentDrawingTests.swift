import Testing

@testable import KitchnCore

@Suite("Pictogrammes et initiales")
struct EquipmentDrawingTests {
  @Test(
    "Le dessin se déduit du nom, accents et majuscules ignorés",
    arguments: [
      ("Armoire froide positive", EquipmentDrawing.fridge), ("Four mixte", .oven),
      ("Machine à glaçons", .ice), ("Lave-vaisselle à capot", .dishwasher),
      ("Machine à café", .coffee), ("Table réfrigérée", .counter),
      ("Cellule de refroidissement", .blast), ("Trancheur", .machine), ("", .machine),
    ])
  func drawing(name: String, expected: EquipmentDrawing) {
    #expect(EquipmentDrawing(name: name) == expected)
  }

  @Test("Seuls les appareils chauds ou froids prennent une teinte")
  func temperature() {
    #expect(EquipmentDrawing.fryer.temperature == .hot)
    #expect(EquipmentDrawing.coldroom.temperature == .cold)
    #expect(EquipmentDrawing.dishwasher.temperature == nil)
  }

  @Test(
    "Initiales du prénom et du nom",
    arguments: [("Camille Durand", "CD"), ("camille", "C"), ("", "")])
  func initials(name: String, expected: String) {
    #expect(name.initials == expected)
  }
}
