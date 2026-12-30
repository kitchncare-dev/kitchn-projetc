import KitchnCore
import SwiftUI

/// L'appareil vu de face, au trait, comme sur le site. Décoratif : son nom est toujours écrit à côté.
struct EquipmentIcon: View {
  let name: String

  var body: some View {
    let drawing = EquipmentDrawing(name: name)
    Image("equipment-\(drawing.rawValue)")
      .foregroundStyle(ink(drawing.temperature))
      .frame(width: 48, height: 48)
      .background(fill(drawing.temperature), in: .rect(cornerRadius: .panelCorner))
      .accessibilityHidden(true)
  }

  private func ink(_ temperature: EquipmentDrawing.Temperature?) -> Color {
    switch temperature {
    case .hot: Color(.applianceHot)
    case .cold: Color(.applianceCold)
    case nil: Color(.ink)
    }
  }

  private func fill(_ temperature: EquipmentDrawing.Temperature?) -> Color {
    switch temperature {
    case .hot: Color(.applianceHotFill)
    case .cold: Color(.applianceColdFill)
    case nil: Color(.subtle)
    }
  }
}

/// Initiales d'une personne. Décoratif : son nom est toujours écrit à côté.
struct Avatar: View {
  let name: String

  var body: some View {
    Text(name.initials)
      .font(.panelTitle)
      .foregroundStyle(Color(.ink))
      .frame(width: 56, height: 56)
      .background(Color(.subtle), in: .circle)
      .accessibilityHidden(true)
  }
}

/// Tête d'une carte ou d'une page : le dessin de l'appareil et son nom.
struct CardHeading: View {
  let name: String
  var font = Font.cardTitle

  var body: some View {
    HStack(spacing: 12) {
      EquipmentIcon(name: name)
      Text(name)
        .font(font)
        .foregroundStyle(Color(.ink))
        .fixedSize(horizontal: false, vertical: true)
    }
  }
}
