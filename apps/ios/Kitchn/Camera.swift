import KitchnCore
import SwiftUI
import UniformTypeIdentifiers

/// Appareil photo du système. SwiftUI n'en propose pas.
struct Camera: UIViewControllerRepresentable {
  enum Shot {
    case photo(UIImage)
    /// `nil` si la vidéo n'a pas pu être copiée
    case video(UploadedVideo?)
  }

  /// En secondes ; sans elle, photos seulement
  var maximumVideoDuration: Int?
  /// `nil` si la personne renonce
  let onFinish: @MainActor (Shot?) -> Void

  func makeUIViewController(context: Context) -> UIImagePickerController {
    let controller = UIImagePickerController()
    controller.sourceType = .camera
    if let maximumVideoDuration {
      controller.mediaTypes = [UTType.image.identifier, UTType.movie.identifier]
      controller.videoMaximumDuration = TimeInterval(maximumVideoDuration)
      controller.videoQuality = .typeHigh
    }
    controller.delegate = context.coordinator
    return controller
  }

  func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

  func makeCoordinator() -> Coordinator { Coordinator(onFinish: onFinish) }

  final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate
  {
    private let onFinish: @MainActor (Shot?) -> Void

    init(onFinish: @escaping @MainActor (Shot?) -> Void) { self.onFinish = onFinish }

    func imagePickerController(
      _ picker: UIImagePickerController,
      didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
    ) {
      if let url = info[.mediaURL] as? URL {
        // Le système efface l'original dès la fermeture : la copie se fait ici
        onFinish(.video(UploadedVideo(copying: url)))
      } else {
        onFinish((info[.originalImage] as? UIImage).map(Shot.photo))
      }
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { onFinish(nil) }
  }
}
