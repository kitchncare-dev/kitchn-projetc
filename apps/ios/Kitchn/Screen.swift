import SwiftUI

extension CGFloat {
  /// Rayon de tout ce qui contient ou se touche (`rounded-xl` sur le site)
  static let panelCorner: CGFloat = 14
}

extension ContainerValues {
  /// Posé sur le fond de l'écran, sans panneau autour
  @Entry var isBare = false
  /// Séparé de la ligne précédente par un filet
  @Entry var isRuled = false
}

extension View {
  /// Rend la section qui contient cette vue sans panneau : bouton principal, champs, en-tête de page.
  func bare() -> some View {
    containerValue(\.isBare, true)
  }

  /// Lignes d'une liste à l'intérieur d'un panneau.
  func ruled() -> some View {
    containerValue(\.isRuled, true)
  }

  /// Carte ou panneau : fond clair et filet fin, sans ombre.
  func panel(_ line: Color = Color(.hairline), fill: Color = Color(.card)) -> some View {
    background(fill, in: .rect(cornerRadius: .panelCorner))
      .overlay {
        RoundedRectangle(cornerRadius: .panelCorner)
          .strokeBorder(line)
          .allowsHitTesting(false)
      }
  }
}

/// Page qui défile. Chaque `Section` devient un panneau du site : titre dedans, note dessous. Tout est créé d'emblée,
/// sans `LazyVStack` : ses hauteurs estimées figeaient les formulaires longs au défilement.
struct Screen<Content: View>: View {
  private let content: Content

  init(@ViewBuilder content: () -> Content) {
    self.content = content()
  }

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 16) {
        ForEach(sections: content) { ScreenSection(section: $0) }
      }
      .padding(.horizontal, 16)
      .padding(.top, 8)
      .padding(.bottom, 32)
    }
    // Ici, et non sur chaque panneau : une ligne prend les styles de la page qui la déclare
    .buttonStyle(.secondary)
    .toggleStyle(.brand)
    .labeledContentStyle(.fact)
    .background(Color(.paper))
  }
}

private struct ScreenSection: View {
  let section: SectionConfiguration

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if isBare {
        rows
      } else {
        rows
          .padding(16)
          .panel()
      }
      if !section.footer.isEmpty {
        section.footer
          .font(.meta)
          .foregroundStyle(Color(.inkMuted))
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    // Sans panneau, seul l'espace sépare un titre de ce qui précède
    .padding(.top, isBare && !section.header.isEmpty ? 12 : 0)
  }

  private var isBare: Bool {
    section.content.contains { $0.containerValues.isBare }
  }

  private var rows: some View {
    VStack(alignment: .leading, spacing: 14) {
      if !section.header.isEmpty {
        section.header
          .font(.panelTitle)
          .foregroundStyle(Color(.ink))
          .accessibilityAddTraits(.isHeader)
      }
      ForEach(section.content) { row in
        if row.containerValues.isRuled, row.id != section.content.first?.id {
          Rectangle()
            .fill(Color(.hairline))
            .frame(height: 1)
            .accessibilityHidden(true)
        }
        row
          .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
  }
}

/// Rien à montrer : pourquoi, et quoi faire.
struct EmptyState<Actions: View>: View {
  private let title: String
  private let icon: String
  private let message: String
  private let actions: Actions

  init(
    _ title: String, icon: String, message: String,
    @ViewBuilder actions: () -> Actions
  ) {
    self.title = title
    self.icon = icon
    self.message = message
    self.actions = actions()
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Image(systemName: icon)
        .font(.title2)
        .foregroundStyle(Color(.ink))
        .frame(width: 48, height: 48)
        .background(Color(.subtle), in: .rect(cornerRadius: .panelCorner))
        .accessibilityHidden(true)
      Text(title)
        .font(.panelTitle)
        .foregroundStyle(Color(.ink))
        .accessibilityAddTraits(.isHeader)
      Text(message)
        .foregroundStyle(Color(.inkMuted))
      actions
        .buttonStyle(.secondary)
        .padding(.top, 4)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.vertical, 16)
    .bare()
  }
}

extension EmptyState where Actions == EmptyView {
  init(_ title: String, icon: String, message: String) {
    self.init(title, icon: icon, message: message) { EmptyView() }
  }
}

/// Recherche sans réponse.
struct NoResult: View {
  let search: String

  var body: some View {
    EmptyState(
      "Aucun résultat", icon: "magnifyingglass", message: "Rien ne correspond à « \(search) ».")
  }
}

/// Fin d'une liste lue par pages : la suite est demandée quand cette ligne arrive à l'écran.
struct LoadMoreRow: View {
  /// Nombre d'éléments déjà lus : il change quand une page arrive
  let count: Int
  let load: @MainActor () async -> Void
  @State private var isVisible = false

  var body: some View {
    ProgressView()
      .accessibilityLabel("Chargement de la suite")
      .frame(maxWidth: .infinity)
      .onScrollVisibilityChange { isVisible = $0 }
      .task(id: isVisible ? count : nil) {
        if isVisible { await load() }
      }
  }
}

/// Première lecture en cours : la forme de ce qui arrive.
struct LoadingView: View {
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var isDimmed = false

  var body: some View {
    VStack(spacing: 16) {
      ForEach(0..<3, id: \.self) { _ in
        VStack(alignment: .leading, spacing: 12) {
          bar(width: 180, height: 18)
          bar(width: 120, height: 12)
          bar(width: 220, height: 12)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .panel()
      }
    }
    .opacity(isDimmed ? 0.5 : 1)
    .onAppear {
      guard !reduceMotion else { return }
      withAnimation(.easeInOut(duration: 0.9).repeatForever()) { isDimmed = true }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Chargement")
    .bare()
  }

  private func bar(width: CGFloat, height: CGFloat) -> some View {
    RoundedRectangle(cornerRadius: height / 3)
      .fill(Color(.subtle))
      .frame(width: width, height: height)
  }
}

/// Le même chargement, quand il occupe tout l'écran.
struct LoadingScreen: View {
  var body: some View {
    Screen { LoadingView() }
  }
}
