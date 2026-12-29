import SwiftUI
import UIKit

/// Polices du site : Space Grotesk pour les titres, IBM Plex Sans pour le texte. Toutes suivent la taille de texte
/// choisie dans iOS. Une vue prend un rôle de cette liste, jamais une police ni une taille écrite sur place.
extension Font {
  /// Nom de la marque
  static let brand = grotesk("Bold", 44, .largeTitle)
  /// Code ou montant à lire de loin
  static let figure = grotesk("Bold", 36, .largeTitle).monospacedDigit()
  /// Objet d'une page de détail
  static let pageTitle = grotesk("Bold", 28, .title)
  /// Titre d'un panneau
  static let panelTitle = grotesk("SemiBold", 20, .title3)
  /// Titre d'une carte dans une liste
  static let cardTitle = grotesk("SemiBold", 18, .headline)

  static let bodyText = custom("IBMPlexSans-Regular", size: 17, relativeTo: .body)
  /// Libellé, bouton, texte mis en avant
  static let emphasis = custom("IBMPlexSans-Medium", size: 17, relativeTo: .body)
  /// Informations secondaires
  static let meta = custom("IBMPlexSans-Regular", size: 15, relativeTo: .subheadline)
  static let metaEmphasis = custom("IBMPlexSans-Medium", size: 15, relativeTo: .subheadline)
  static let note = custom("IBMPlexSans-Regular", size: 13, relativeTo: .footnote)

  private static func grotesk(_ weight: String, _ size: CGFloat, _ style: TextStyle) -> Font {
    custom("SpaceGrotesk-\(weight)", size: size, relativeTo: style)
  }
}

/// Barres dessinées par le système : mêmes polices que le reste.
@MainActor
enum SystemBars {
  static func applyBrand() {
    let navigation = UINavigationBar.appearance()
    navigation.largeTitleTextAttributes = attributes("SpaceGrotesk-Bold", 32, .largeTitle)
    navigation.titleTextAttributes = attributes("SpaceGrotesk-SemiBold", 17, .headline)
    if let tab = UIFont(name: "IBMPlexSans-Medium", size: 11) {
      UITabBarItem.appearance().setTitleTextAttributes([.font: tab], for: .normal)
    }
  }

  private static func attributes(
    _ name: String, _ size: CGFloat, _ style: UIFont.TextStyle
  ) -> [NSAttributedString.Key: Any] {
    guard let font = UIFont(name: name, size: size) else { return [:] }
    return [
      .font: UIFontMetrics(forTextStyle: style).scaledFont(for: font),
      .foregroundColor: UIColor(resource: .ink),
    ]
  }
}
