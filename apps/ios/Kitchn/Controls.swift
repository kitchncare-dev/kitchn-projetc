import SwiftUI

// Boutons, choix et interrupteurs du site, à la place de ceux d'iOS.

/// Action principale : encre pleine.
struct PrimaryButtonStyle: ButtonStyle {
  @Environment(\.isEnabled) private var isEnabled

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.emphasis)
      .multilineTextAlignment(.center)
      .foregroundStyle(Color(.paper))
      .padding(.horizontal, 20)
      .padding(.vertical, 10)
      .frame(maxWidth: .infinity, minHeight: 52)
      .background(Color(.ink), in: .rect(cornerRadius: .panelCorner))
      .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.5)
      .pressed(configuration.isPressed)
  }
}

/// Autre action : fond gris et filet, sur toute la largeur.
struct SecondaryButtonStyle: ButtonStyle {
  @Environment(\.isEnabled) private var isEnabled

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.emphasis)
      .multilineTextAlignment(.center)
      .foregroundStyle(configuration.role == .destructive ? Color(.danger) : Color(.ink))
      .padding(.horizontal, 16)
      .padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 48)
      .panel(fill: configuration.role == .destructive ? .clear : Color(.subtle))
      .contentShape(.rect)
      .opacity(isEnabled ? (configuration.isPressed ? 0.7 : 1) : 0.5)
      .pressed(configuration.isPressed)
  }
}

/// Ligne ou carte qui ouvre un écran : flèche à droite, toute la surface se touche.
struct OpenButtonStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    HStack(spacing: 12) {
      configuration.label
        .frame(maxWidth: .infinity, alignment: .leading)
      Image(systemName: "chevron.right")
        .font(.footnote.weight(.semibold))
        .foregroundStyle(Color(.inkMuted))
        .accessibilityHidden(true)
    }
    .foregroundStyle(Color(.ink))
    .multilineTextAlignment(.leading)
    .frame(minHeight: 44)
    // La carte se touche jusqu'à son bord
    .contentShape(Rectangle().inset(by: -12))
    .opacity(configuration.isPressed ? 0.6 : 1)
    .pressed(configuration.isPressed)
  }
}

/// Action discrète : un lien cuivre.
struct TextLinkButtonStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.emphasis)
      .multilineTextAlignment(.leading)
      .foregroundStyle(configuration.role == .destructive ? Color(.danger) : Color(.accent))
      .frame(minHeight: 44)
      .contentShape(.rect)
      .opacity(configuration.isPressed ? 0.6 : 1)
  }
}

/// Mot proposé, à ajouter au texte d'un appui.
struct ChipButtonStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.metaEmphasis)
      .foregroundStyle(Color(.ink))
      .padding(.horizontal, 14)
      .frame(minHeight: 44)
      .background(Color(.subtle), in: .rect(cornerRadius: .panelCorner))
      .opacity(configuration.isPressed ? 0.7 : 1)
      .pressed(configuration.isPressed)
  }
}

extension View {
  /// Léger enfoncement à l'appui, comme sur le site.
  fileprivate func pressed(_ isPressed: Bool) -> some View {
    scaleEffect(isPressed ? 0.98 : 1)
      .animation(.easeOut(duration: 0.15), value: isPressed)
  }
}

extension ButtonStyle where Self == PrimaryButtonStyle {
  static var primary: PrimaryButtonStyle { PrimaryButtonStyle() }
}

extension ButtonStyle where Self == SecondaryButtonStyle {
  static var secondary: SecondaryButtonStyle { SecondaryButtonStyle() }
}

extension ButtonStyle where Self == TextLinkButtonStyle {
  static var textLink: TextLinkButtonStyle { TextLinkButtonStyle() }
}

extension ButtonStyle where Self == ChipButtonStyle {
  static var chip: ChipButtonStyle { ChipButtonStyle() }
}

extension ButtonStyle where Self == OpenButtonStyle {
  static var open: OpenButtonStyle { OpenButtonStyle() }
}

/// Interrupteur du site : piste à filet, cuivre quand il est actif.
struct BrandToggleStyle: ToggleStyle {
  /// Interrupteur avant le libellé, comme « En ligne » dans l'en-tête du site
  var isLeading = false
  @Environment(\.isEnabled) private var isEnabled

  func makeBody(configuration: Configuration) -> some View {
    Button {
      configuration.isOn.toggle()
    } label: {
      HStack(spacing: 12) {
        if isLeading { track(configuration.isOn) }
        configuration.label
          .foregroundStyle(Color(.ink))
          .multilineTextAlignment(.leading)
          .frame(maxWidth: .infinity, alignment: .leading)
        if !isLeading { track(configuration.isOn) }
      }
      .frame(minHeight: 44)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .opacity(isEnabled ? 1 : 0.5)
    // VoiceOver l'annonce et le règle comme un interrupteur d'iOS
    .accessibilityRepresentation {
      Toggle(isOn: configuration.$isOn) { configuration.label }
        .toggleStyle(.switch)
    }
  }

  private func track(_ isOn: Bool) -> some View {
    Capsule()
      .fill(isOn ? Color(.accent) : Color(.subtle))
      .strokeBorder(isOn ? Color(.accent) : Color(.fieldLine))
      .frame(width: 46, height: 28)
      .overlay(alignment: isOn ? .trailing : .leading) {
        Circle()
          .fill(isOn ? Color(.onAccent) : Color(.fieldLine))
          .frame(width: 20, height: 20)
          .padding(4)
      }
      .animation(.easeOut(duration: 0.15), value: isOn)
  }
}

extension ToggleStyle where Self == BrandToggleStyle {
  static var brand: BrandToggleStyle { BrandToggleStyle() }
}

/// Information : libellé en gris, valeur à l'encre. L'un sous l'autre quand le texte est long ou grand.
struct FactStyle: LabeledContentStyle {
  func makeBody(configuration: Configuration) -> some View {
    ViewThatFits(in: .horizontal) {
      HStack(alignment: .firstTextBaseline, spacing: 16) {
        label(configuration)
          .fixedSize()
        Spacer(minLength: 0)
        value(configuration)
          .fixedSize()
      }
      VStack(alignment: .leading, spacing: 2) {
        label(configuration)
        value(configuration)
      }
    }
    // VoiceOver lit le libellé et sa valeur d'un trait
    .accessibilityElement(children: .combine)
  }

  private func label(_ configuration: Configuration) -> some View {
    VStack(alignment: .leading, spacing: 2) { configuration.label }
      .foregroundStyle(Color(.inkMuted))
  }

  private func value(_ configuration: Configuration) -> some View {
    configuration.content
      .font(.emphasis)
      .foregroundStyle(Color(.ink))
  }
}

extension LabeledContentStyle where Self == FactStyle {
  static var fact: FactStyle { FactStyle() }
}

/// Vues d'une même liste : un bloc gris, l'onglet ouvert en clair. La rangée défile si elle est trop large.
struct Tabs<Value: Hashable>: View {
  private let label: String
  private let options: [Value]
  @Binding private var selection: Value
  private let title: (Value) -> String

  init(
    _ label: String, selection: Binding<Value>, options: [Value],
    title: @escaping (Value) -> String
  ) {
    self.label = label
    self.options = options
    _selection = selection
    self.title = title
  }

  var body: some View {
    ViewThatFits(in: .horizontal) {
      row
      ScrollView(.horizontal) { row }
        .scrollIndicators(.hidden)
    }
    .background(Color(.subtle), in: .rect(cornerRadius: .panelCorner))
    .clipShape(.rect(cornerRadius: .panelCorner))
    .accessibilityElement(children: .contain)
    .accessibilityLabel(label)
    .bare()
  }

  private var row: some View {
    HStack(spacing: 4) {
      ForEach(options, id: \.self) { option in
        let isOpen = option == selection
        Button {
          selection = option
        } label: {
          Text(title(option))
            .font(.metaEmphasis)
            .lineLimit(1)
            .fixedSize()
            .foregroundStyle(isOpen ? Color(.ink) : Color(.inkMuted))
            .padding(.horizontal, 8)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background {
              if isOpen {
                RoundedRectangle(cornerRadius: 10)
                  .fill(Color(.card))
                  .strokeBorder(Color(.hairline))
              }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOpen ? .isSelected : [])
      }
    }
    .padding(4)
  }
}

/// Choix unique en cartes : la carte choisie est cernée de cuivre.
struct ChoiceCards<Value: Hashable, Label: View>: View {
  private let options: [Value]
  @Binding private var selection: Value
  private let label: (Value) -> Label

  init(
    selection: Binding<Value>, options: [Value], @ViewBuilder label: @escaping (Value) -> Label
  ) {
    self.options = options
    _selection = selection
    self.label = label
  }

  var body: some View {
    VStack(spacing: 8) {
      ForEach(options, id: \.self) { option in
        let isChosen = option == selection
        Button {
          selection = option
        } label: {
          ChoiceCard(isChosen: isChosen) { label(option) }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isChosen ? .isSelected : [])
      }
    }
    .bare()
  }
}

/// Une carte de choix : pastille ronde pour un seul choix, coche pour plusieurs.
struct ChoiceCard<Label: View>: View {
  private let isChosen: Bool
  private let isMultiple: Bool
  private let label: Label

  init(isChosen: Bool, isMultiple: Bool = false, @ViewBuilder label: () -> Label) {
    self.isChosen = isChosen
    self.isMultiple = isMultiple
    self.label = label()
  }

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: symbol)
        .font(.title3)
        .foregroundStyle(isChosen ? Color(.accent) : Color(.fieldLine))
        .accessibilityHidden(true)
      label
        .foregroundStyle(Color(.ink))
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .frame(minHeight: 56)
    .panel(
      isChosen ? Color(.accent) : Color(.hairline),
      fill: isChosen ? Color(.accentSoft) : Color(.card)
    )
    .contentShape(.rect)
  }

  private var symbol: String {
    if isMultiple { return isChosen ? "checkmark.square.fill" : "square" }
    return isChosen ? "largecircle.fill.circle" : "circle"
  }
}

/// Liste déroulante : libellé au-dessus, choix en cours dans un champ.
struct MenuField<Value: Hashable, Options: View>: View {
  private let label: String
  private let current: String
  @Binding private var selection: Value
  private let options: Options

  /// `current` : libellé du choix en cours
  init(
    _ label: String, current: String, selection: Binding<Value>,
    @ViewBuilder options: () -> Options
  ) {
    self.label = label
    self.current = current
    _selection = selection
    self.options = options()
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(label)
        .font(.metaEmphasis)
        .foregroundStyle(Color(.ink))
        .accessibilityHidden(true)
      Menu {
        Picker(label, selection: $selection) { options }
      } label: {
        HStack(spacing: 12) {
          Text(current)
            .font(.bodyText)
            .multilineTextAlignment(.leading)
          Spacer(minLength: 0)
          Image(systemName: "chevron.down")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(Color(.inkMuted))
        }
        .foregroundStyle(Color(.ink))
        .fieldBox()
      }
      .buttonStyle(.plain)
      .accessibilityLabel(label)
      .accessibilityValue(current)
    }
    .bare()
  }
}

/// Nombre réglé par pas.
struct QuantityField: View {
  let label: String
  let text: String
  @Binding var value: Int
  let range: ClosedRange<Int>
  var step = 1

  var body: some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 0) {
        Text(label)
          .font(.meta)
          .foregroundStyle(Color(.inkMuted))
        Text(text)
          .font(.panelTitle.monospacedDigit())
          .foregroundStyle(Color(.ink))
      }
      .padding(.vertical, 6)
      Spacer(minLength: 0)
      button("minus", to: value - step)
      button("plus", to: value + step)
    }
    .fieldBox()
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
    .accessibilityValue(text)
    .accessibilityAdjustableAction { direction in
      switch direction {
      case .increment: set(value + step)
      case .decrement: set(value - step)
      @unknown default: break
      }
    }
    .bare()
  }

  private func button(_ symbol: String, to next: Int) -> some View {
    Button {
      set(next)
    } label: {
      Image(systemName: symbol)
        .fontWeight(.medium)
        .foregroundStyle(Color(.ink))
        .frame(width: 44, height: 44)
        .background(Color(.subtle), in: .rect(cornerRadius: 10))
    }
    .buttonStyle(.plain)
    .disabled(!range.contains(next))
    .opacity(range.contains(next) ? 1 : 0.4)
  }

  private func set(_ next: Int) {
    if range.contains(next) { value = next }
  }
}

extension View {
  /// Sélecteur de date du site : libellé au-dessus, jour et heure dans un champ.
  func dateField(_ label: String) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(label)
        .font(.metaEmphasis)
        .foregroundStyle(Color(.ink))
        .accessibilityHidden(true)
      labelsHidden()
        .padding(.vertical, 4)
        .fieldBox()
    }
    .bare()
  }

  /// Contour d'un champ : 52 points de haut, angles des boutons.
  func fieldBox(_ line: Color = Color(.fieldLine)) -> some View {
    padding(.horizontal, 16)
      .padding(.vertical, 4)
      .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
      .panel(line)
      .contentShape(.rect)
  }
}
